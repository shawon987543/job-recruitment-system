import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MailModule } from '../mail/mail.module';
import { Company } from './entities/company.entity';
import { User } from '../users/entities/user.entity';
import { CompanyAdminApplication } from '../users/entities/company-admin-application.entity';
import { CompaniesController } from './companies.controller';
import { CompaniesService } from './companies.service';
import { NotificationsModule } from '../notifications/notifications.module';

import { Job } from '../jobs/entities/job.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Company,
      Job,
      User,
      CompanyAdminApplication,
    ]),
    MailModule,
    NotificationsModule,
  ],
  controllers: [CompaniesController],
  providers: [CompaniesService],
  exports: [CompaniesService],
})
export class CompaniesModule {}
