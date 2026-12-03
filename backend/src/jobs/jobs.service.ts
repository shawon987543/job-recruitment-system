
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { Job, JobStatus } from './entities/job.entity';
import { CreateJobDto } from './dto/create-job.dto';
import { UpdateJobDto } from './dto/update-job.dto';
import { DatePosted, SearchJobsDto } from './dto/search-jobs.dto';

import { Company } from '../companies/entities/company.entity';
import { CompanyStatus } from '../common/enums/company-status.enum';

import { User } from '../users/entities/user.entity';
import { Role } from '../common/enums/role.enum';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType, Notification } from '../notifications/entities/notification.entity';


@Injectable()
export class JobsService {
  constructor(
    @InjectRepository(Job)
    private readonly jobsRepository: Repository<Job>,

    @InjectRepository(Company)
    private readonly companiesRepository: Repository<Company>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    private readonly notificationsService: NotificationsService,
  ) {}

  // ........
  // Job Service
  //.............

  private async notifyActiveSuperAdmins(
  job: Job,
  companyName: string,
) {
  try {
    const admins = await this.userRepository.find({
      where: {
        role: Role.SUPER_ADMIN,
        isActive: true,
      },
      select: {
        id: true,
      },
    });

    await Promise.all(
      admins.map((admin) =>
        this.notificationsService.createAndSend({
          userId: admin.id,
          title: 'New Job Published',
          message: `${companyName} has published a new job: "${job.title}".`,
          type: NotificationType.NEW_JOB_PUBLISHED,
          referenceId: job.id,
          referenceType: 'JOB',
        }),
      ),
    );
  } catch (error) {
    console.error(
      'Failed to notify Super Admins about published job:',
      error,
    );
  }
}


  // ==========================================
  // COMPANY APPROVAL CHECK
  // ==========================================

  private async getApprovedCompanyIds(): Promise<number[]> {
    const companies = await this.companiesRepository.find({
      select: {
        id: true,
      },
      where: {
        isActive: true,
        status: CompanyStatus.APPROVED,
      },
    });

    return companies.map((company) => company.id);
  }

  private async ensureCompanyCanManageJobs(
    companyId: number | null,
  ): Promise<Company> {
    if (!companyId) {
      throw new ForbiddenException(
        'Your account is not assigned to a company.',
      );
    }

    const company = await this.companiesRepository.findOne({
      where: {
        id: companyId,
        isActive: true,
        status: CompanyStatus.APPROVED,
      },
    });

    if (!company) {
      throw new ForbiddenException(
        'Your company must be active and approved to manage jobs.',
      );
    }

    return company;
  }

  // ==========================================
  // SUPER ADMIN: VIEW ALL JOBS
  // ==========================================

  async findAllForSuperAdmin() {
    const jobs = await this.jobsRepository.find({
      order: {
        createdAt: 'DESC',
      },
    });

    if (jobs.length === 0) {
      return [];
    }

    const companies = await this.companiesRepository.find({
      where: {
        id: In([...new Set(jobs.map((job) => job.companyId))]),
      },
      select: {
        id: true,
        name: true,
      },
    });
    const companyNames = new Map(
      companies.map((company) => [company.id, company.name]),
    );

    return jobs.map((job) => ({
      ...job,
      companyName: companyNames.get(job.companyId) ?? 'Company',
    }));
  }

  // ==========================================
  // SUPER ADMIN: VIEW ONE JOB
  // ==========================================

  async findOneForSuperAdmin(id: number) {
    const job = await this.jobsRepository.findOne({
      where: { id },
    });

    if (!job) {
      throw new NotFoundException('Job not found.');
    }

    const company = await this.companiesRepository.findOne({
      where: {
        id: job.companyId,
      },
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
        isActive: true,
      },
    });

    return {
      ...job,
      company,
    };
  }

  // ==========================================
  // SUPER ADMIN: UPDATE JOB
  // ==========================================

  async updateForSuperAdmin(
    id: number,
    dto: UpdateJobDto,
  ) {
    const job = await this.jobsRepository.findOne({
      where: { id },
    });

    if (!job) {
      throw new NotFoundException('Job not found.');
    }

    const minSalary = dto.salaryMin ?? job.salaryMin;
    const maxSalary = dto.salaryMax ?? job.salaryMax;

    if (
      minSalary !== null &&
      minSalary !== undefined &&
      maxSalary !== null &&
      maxSalary !== undefined &&
      minSalary > maxSalary
    ) {
      throw new BadRequestException(
        'Minimum salary cannot exceed maximum salary.',
      );
    }

    Object.assign(job, dto);

    return this.jobsRepository.save(job);
  }

  // ==========================================
  // SUPER ADMIN: UPDATE JOB STATUS
  // ==========================================

  async updateStatusForSuperAdmin(
    id: number,
    status: JobStatus,
  ) {
    const job = await this.jobsRepository.findOne({
      where: { id },
    });

    if (!job) {
      throw new NotFoundException('Job not found.');
    }

    job.status = status;

    return this.jobsRepository.save(job);
  }

  // ==========================================
  // PUBLIC: BROWSE AND SEARCH JOBS
  // ==========================================

    async findPublicJobs(filters: SearchJobsDto = {}) {
    if (
      filters.minSalary !== undefined &&
      filters.maxSalary !== undefined &&
      filters.minSalary > filters.maxSalary
    ) {
      throw new BadRequestException(
        'Minimum salary cannot be greater than maximum salary.',
      );
    }

    const companyIds = await this.getApprovedCompanyIds();

    if (companyIds.length === 0) {
      return [];
    }

    const query = this.jobsRepository
      .createQueryBuilder('job')
      .where('job.status = :status', {
        status: JobStatus.PUBLISHED,
      })
      .andWhere('job.companyId IN (:...companyIds)', {
        companyIds,
      })
      .andWhere(
        '(job.deadline IS NULL OR job.deadline >= CURRENT_DATE)',
      );

    // 1. Search by job title
    if (filters.title?.trim()) {
      query.andWhere('job.title ILIKE :title', {
        title: `%${filters.title.trim()}%`,
      });
    }

    // 2. Filter by category
    if (filters.category?.trim()) {
      query.andWhere('job.category ILIKE :category', {
        category: filters.category.trim(),
      });
    }

    // 3. Filter by location
    if (filters.location?.trim()) {
      query.andWhere('job.location ILIKE :location', {
        location: `%${filters.location.trim()}%`,
      });
    }

    // 4. Filter by job type
    if (filters.jobType) {
      query.andWhere('job.jobType = :jobType', {
        jobType: filters.jobType,
      });
    }

    // 5. Filter by experience level
    if (filters.experienceLevel) {
      query.andWhere(
        'job.experienceLevel = :experienceLevel',
        {
          experienceLevel: filters.experienceLevel,
        },
      );
    }

    // 6. Filter by date posted
    if (filters.datePosted) {
      const dateIntervals: Record<DatePosted, string> = {
        [DatePosted.LAST_24_HOURS]: '1 day',
        [DatePosted.LAST_7_DAYS]: '7 days',
        [DatePosted.LAST_30_DAYS]: '30 days',
      };

      query.andWhere(
        `job.createdAt >= NOW() - INTERVAL '${dateIntervals[filters.datePosted]}'`,
      );
    }

    // 7. Filter by salary range
    if (filters.minSalary !== undefined) {
      query.andWhere(
        '(job.salaryMax IS NULL OR job.salaryMax >= :minSalary)',
        { minSalary: filters.minSalary },
      );
    }

    if (filters.maxSalary !== undefined) {
      query.andWhere(
        '(job.salaryMin IS NULL OR job.salaryMin <= :maxSalary)',
        { maxSalary: filters.maxSalary },
      );
    }

    // 8. Filter by tags (comma-separated search values)
    if (filters.tags?.trim()) {
      const tags = [
        ...new Set(
          filters.tags
            .split(',')
            .map((tag) => tag.trim().toLowerCase())
            .filter(Boolean),
        ),
      ];

      if (tags.length > 0) {
        query.andWhere(
            `EXISTS (
            SELECT 1
            FROM unnest(job.tags) AS t(value)
            WHERE LOWER(t.value) = ANY(:tags)
          )`,
          { tags },
        );
      }
    }

    const jobs = await query
      .orderBy('job.createdAt', 'DESC')
      .getMany();

    if (jobs.length === 0) {
      return [];
    }

    const companyIdsForJobs = [
      ...new Set(jobs.map((job) => job.companyId)),
    ];

    const companies = await this.companiesRepository.find({
      where: {
        id: In(companyIdsForJobs),
      },
      select: {
        id: true,
        name: true,
      },
    });

    const companyNames = new Map(
      companies.map((company) => [
        company.id,
        company.name,
      ]),
    );

    return jobs.map((job) => ({
      ...job,
      companyName:
        companyNames.get(job.companyId) ?? 'Company',
    }));
  }

  // ==========================================
  // PUBLIC: VIEW ONE PUBLISHED JOB
  // ==========================================

  async findPublicJobById(id: number) {
    const job = await this.jobsRepository
      .createQueryBuilder('job')
      .where('job.id = :id', { id })
      .andWhere('job.status = :status', {
        status: JobStatus.PUBLISHED,
      })
      .andWhere(
        '(job.deadline IS NULL OR job.deadline >= CURRENT_DATE)',
      )
      .getOne();

    if (!job) {
      throw new NotFoundException(
        'Job not found or no longer available.',
      );
    }

    const company = await this.companiesRepository.findOne({
      where: {
        id: job.companyId,
        isActive: true,
        status: CompanyStatus.APPROVED,
      },
    });

    if (!company) {
      throw new NotFoundException(
        'Job not found or no longer available.',
      );
    }

    return {
      ...job,
      companyName: company.name,
    };
  }

  // ==========================================
  // COMPANY ADMIN: VIEW OWN JOBS
  // ==========================================

  async findMyJobs(companyId: number | null) {
    await this.ensureCompanyCanManageJobs(companyId);

    return this.jobsRepository.find({
      where: {
        companyId: companyId!,
      },
      order: {
        createdAt: 'DESC',
      },
    });
  }

  // ==========================================
  // COMPANY ADMIN: CREATE JOB
  // ==========================================

  async create(
    dto: CreateJobDto,
    userId: number,
    companyId: number | null,
  ) {
    const company = await this.ensureCompanyCanManageJobs(
      companyId,
    );

    if (
      dto.salaryMin !== undefined &&
      dto.salaryMax !== undefined &&
      dto.salaryMin > dto.salaryMax
    ) {
      throw new BadRequestException(
        'Minimum salary cannot exceed maximum salary.',
      );
    }

    const job = this.jobsRepository.create({
      ...dto,
      companyId: company.id,
      createdBy: userId,
      status: JobStatus.DRAFT,
    });

    return this.jobsRepository.save(job);
  }

  // ==========================================
  // COMPANY ADMIN: FIND OWN JOB
  // ==========================================

  private async findOwnedJob(
    id: number,
    companyId: number | null,
  ): Promise<Job> {
    await this.ensureCompanyCanManageJobs(companyId);

    const job = await this.jobsRepository.findOne({
      where: {
        id,
        companyId: companyId!,
      },
    });

    if (!job) {
      throw new NotFoundException(
        'Job not found in your company.',
      );
    }

    return job;
  }

  // ==========================================
  // COMPANY ADMIN: UPDATE JOB
  // ==========================================

  async update(
    id: number,
    dto: UpdateJobDto,
    companyId: number | null,
  ) {
    const job = await this.findOwnedJob(id, companyId);

    const minSalary = dto.salaryMin ?? job.salaryMin;
    const maxSalary = dto.salaryMax ?? job.salaryMax;

    if (
      minSalary !== null &&
      minSalary !== undefined &&
      maxSalary !== null &&
      maxSalary !== undefined &&
      minSalary > maxSalary
    ) {
      throw new BadRequestException(
        'Minimum salary cannot exceed maximum salary.',
      );
    }

    Object.assign(job, dto);

    return this.jobsRepository.save(job);
  }

  // ==========================================
  // COMPANY ADMIN: PUBLISH JOB
  // ==========================================

  async publish(
  id: number,
  companyId: number | null,
) {
  const job = await this.findOwnedJob(id, companyId);

  if (job.status === JobStatus.CLOSED) {
    throw new BadRequestException(
      'A closed job cannot be published again.',
    );
  }

  const isNewPublication = job.status !== JobStatus.PUBLISHED;

  job.status = JobStatus.PUBLISHED;

  const savedJob = await this.jobsRepository.save(job);

  if (isNewPublication) {
    const company = await this.companiesRepository.findOne({
      where: { id: job.companyId },
      select: {
        id: true,
        name: true,
      },
    });

    await this.notifyActiveSuperAdmins(
      savedJob,
      company?.name ?? 'A company',
    );
  }

  return savedJob;
}
  // ==========================================
  // COMPANY ADMIN: CLOSE JOB
  // ==========================================

  async close(
    id: number,
    companyId: number | null,
  ) {
    const job = await this.findOwnedJob(id, companyId);

    job.status = JobStatus.CLOSED;

    return this.jobsRepository.save(job);
  }
}
