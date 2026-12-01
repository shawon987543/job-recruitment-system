import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  LessThan,
  Repository,
} from 'typeorm';

import { ChatConversation } from './entities/chat-conversation.entity';
import { ChatParticipant } from './entities/chat-participant.entity';
import { ChatMessage } from './entities/chat-message.entity';
import { ChatGateway } from './chat.gateway';

import { Application, ApplicationStatus } from '../applications/entities/application.entity';
import { Job } from '../jobs/entities/job.entity';
import { User } from '../users/entities/user.entity';
import { Role } from '../common/enums/role.enum';
import type { AuthenticatedUser } from '../common/decorators/current-user.decorator';

import { Company } from '../companies/entities/company.entity';
import { CandidateProfile } from '../candidate-profile/entities/candidate-profile.entity';

import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/entities/notification.entity';

import { ChatConversationApplication } from './entities/chat-conversation-application.entity';
import { CompanyStatus } from '../common/enums/company-status.enum';

@Injectable()
export class ChatService {
  constructor(
    @InjectRepository(ChatConversation)
    private readonly conversationRepository: Repository<ChatConversation>,

    @InjectRepository(ChatConversationApplication)
    private readonly conversationApplicationRepository: Repository<ChatConversationApplication>,

    @InjectRepository(ChatParticipant)
    private readonly participantRepository: Repository<ChatParticipant>,

    @InjectRepository(ChatMessage)
    private readonly messageRepository: Repository<ChatMessage>,

    @InjectRepository(Application)
    private readonly applicationRepository: Repository<Application>,

    @InjectRepository(Job)
    private readonly jobRepository: Repository<Job>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly ChatGateway: ChatGateway,
    private readonly notificationsService: NotificationsService,

    @InjectRepository(Company)
    private readonly companyRepository: Repository<Company>,

    @InjectRepository(CandidateProfile)
    private readonly candidateProfileRepository: Repository<CandidateProfile>,
  ) {}

  private async ensureParticipant(
    conversationId: number,
    userId: number,
    role: Role,
  ): Promise<ChatParticipant> {
    let participant = await this.participantRepository.findOne({
      where: { conversationId, userId },
    });

    if (!participant) {
      participant = this.participantRepository.create({
        conversationId,
        userId,
        role,
        lastReadAt: null,
      });

      participant = await this.participantRepository.save(participant);
    }

    return participant;
  }

  private async ensureConversationAccess(
    conversationId: number,
    userId: number,
  ): Promise<ChatConversation> {
    const conversation = await this.conversationRepository.findOne({
      where: { id: conversationId },
    });

    if (!conversation) {
      throw new NotFoundException('Conversation not found.');
    }

    const participant = await this.participantRepository.findOne({
      where: { conversationId, userId },
    });

    if (!participant) {
      throw new ForbiddenException(
        'You are not a participant in this conversation.',
      );
    }

    return conversation;
  }

  private async getOrCreateSharedConversation(
    candidateId: number,
    companyId: number,
  ): Promise<ChatConversation> {
    let conversation = await this.conversationRepository.findOne({
      where: { candidateId, companyId },
    });

    if (!conversation) {
      conversation = this.conversationRepository.create({
        candidateId,
        companyId,
      });

      try {
        conversation = await this.conversationRepository.save(conversation);
      } catch {
        // Another request may have created this conversation simultaneously.
        conversation = await this.conversationRepository.findOne({
          where: { candidateId, companyId },
        });

        if (!conversation) {
          throw new BadRequestException(
            'Unable to create the conversation.',
          );
        }
      }
    }

    // Add the candidate as a participant.
    await this.ensureParticipant(
      conversation.id,
      candidateId,
      Role.CANDIDATE,
    );

    // Add every active company admin.
    const companyAdmins = await this.userRepository.find({
      where: {
        companyId,
        role: Role.COMPANY_ADMIN,
        isActive: true,
      },
    });

    for (const admin of companyAdmins) {
      await this.ensureParticipant(
        conversation.id,
        admin.id,
        Role.COMPANY_ADMIN,
      );
    }

    return conversation;
  }

  /**
   * Link an application to its candidate-company conversation.
   */
  private async linkApplicationToConversation(
    conversationId: number,
    applicationId: number,
  ): Promise<void> {
    const existingLink = await this.conversationApplicationRepository.findOne({
      where: { applicationId },
    });

    if (existingLink) {
      if (existingLink.conversationId !== conversationId) {
        throw new BadRequestException(
          'This application is already linked to another conversation.',
        );
      }

      return;
    }

    try {
      const link = this.conversationApplicationRepository.create({
        conversationId,
        applicationId,
      });

      await this.conversationApplicationRepository.save(link);
    } catch {
      // Handle simultaneous requests trying to link the same application.
      const existingLink = await this.conversationApplicationRepository.findOne({
        where: { applicationId },
      });

      if (!existingLink || existingLink.conversationId !== conversationId) {
        throw new BadRequestException(
          'Unable to link the application to the conversation.',
        );
      }
    }
  }

  /**
   * Existing application-based chat endpoint.
   * Candidates and company admins can still open application conversations.
   */
  async getOrCreateConversation(
    applicationId: number,
    user: AuthenticatedUser,
  ) {
    if (
      user.role !== Role.CANDIDATE &&
      user.role !== Role.COMPANY_ADMIN
    ) {
      throw new ForbiddenException(
        'Only candidates and company admins can open application conversations.',
      );
    }

    const application = await this.applicationRepository.findOne({
      where: { id: applicationId },
    });

    if (!application) {
      throw new NotFoundException('Application not found.');
    }

    if (application.status === ApplicationStatus.WITHDRAWN) {
      throw new ForbiddenException(
        'Chat is unavailable for a withdrawn application.',
      );
    }

    const job = await this.jobRepository.findOne({
      where: { id: application.jobId },
    });

    if (!job) {
      throw new NotFoundException('Related job not found.');
    }

    if (user.role === Role.CANDIDATE) {
      if (application.candidateId !== user.userId) {
        throw new ForbiddenException(
          'You can only access conversations for your own applications.',
        );
      }
    }

    if (user.role === Role.COMPANY_ADMIN) {
      if (
        user.companyId === null ||
        user.companyId !== job.companyId
      ) {
        throw new ForbiddenException(
          'You can only access conversations belonging to your company.',
        );
      }
    }

    const conversation = await this.getOrCreateSharedConversation(
      application.candidateId,
      job.companyId,
    );

    await this.linkApplicationToConversation(
      conversation.id,
      application.id,
    );

    return conversation;
  }

  /**
   * Candidate starts or opens a conversation directly with a company.
   * No job application is required.
   */
  async getOrCreateCompanyConversation(
    companyId: number,
    user: AuthenticatedUser,
  ) {
    if (user.role !== Role.CANDIDATE) {
      throw new ForbiddenException(
        'Only candidates can start a direct company conversation.',
      );
    }

    const company = await this.companyRepository.findOne({
      where: {
        id: companyId,
        isActive: true,
        status: CompanyStatus.APPROVED,
      },
    });

    if (!company) {
      throw new NotFoundException(
        'Company not found or is not currently available.',
      );
    }

    return this.getOrCreateSharedConversation(
      user.userId,
      company.id,
    );
  }

  async getMyConversations(userId: number) {
    const participants = await this.participantRepository.find({
      where: { userId },
    });

    if (participants.length === 0) {
      return [];
    }

    const conversationIds = participants.map(
      (participant) => participant.conversationId,
    );

    const conversations = await this.conversationRepository.find({
      where: conversationIds.map((id) => ({ id })),
      order: { updatedAt: 'DESC' },
    });

    return Promise.all(
      conversations.map(async (conversation) => {
        const [
          applicationLink,
          company,
          candidate,
          candidateProfile,
          lastMessage,
          currentParticipant,
        ] = await Promise.all([
          this.conversationApplicationRepository.findOne({
            where: { conversationId: conversation.id },
            order: { id: 'ASC' },
          }),
          this.companyRepository.findOne({
            where: { id: conversation.companyId },
          }),
          this.userRepository.findOne({
            where: { id: conversation.candidateId },
          }),
          this.candidateProfileRepository.findOne({
            where: { user: { id: conversation.candidateId } },
          }),
          this.messageRepository.findOne({
            where: { conversationId: conversation.id },
            order: { id: 'DESC' },
          }),
          this.participantRepository.findOne({
            where: { conversationId: conversation.id, userId },
          }),
        ]);

        const application = applicationLink
          ? await this.applicationRepository.findOne({
              where: { id: applicationLink.applicationId },
            })
          : null;
        const job = application
          ? await this.jobRepository.findOne({
              where: { id: application.jobId },
            })
          : null;

        const unreadQuery = this.messageRepository
          .createQueryBuilder('message')
          .where('message.conversationId = :conversationId', {
            conversationId: conversation.id,
          })
          .andWhere('message.senderId != :userId', { userId });

        if (currentParticipant?.lastReadAt) {
          unreadQuery.andWhere('message.createdAt > :lastReadAt', {
            lastReadAt: currentParticipant.lastReadAt,
          });
        }

        const unreadCount = await unreadQuery.getCount();

        return {
          id: conversation.id,
          applicationId: application?.id ?? null,
          jobId: job?.id ?? null,
          candidateId: conversation.candidateId,
          companyId: conversation.companyId,
          createdAt: conversation.createdAt,
          updatedAt: conversation.updatedAt,
          candidate: candidate
            ? {
                id: candidate.id,
                name: candidate.name,
                email: candidate.email,
                profilePictureUrl: candidateProfile?.profilePictureUrl ?? null,
              }
            : null,
          company: company
            ? { id: company.id, name: company.name }
            : null,
          job: job
            ? {
                id: job.id,
                title: job.title,
                location: job.location,
                jobType: job.jobType,
              }
            : null,
          application: application
            ? {
                id: application.id,
                status: application.status,
                appliedAt: application.appliedAt,
              }
            : null,
          lastMessage: lastMessage
            ? {
                id: lastMessage.id,
                senderId: lastMessage.senderId,
                message: lastMessage.message,
                createdAt: lastMessage.createdAt,
              }
            : null,
          unreadCount,
        };
      }),
    );
  }


  async getMessages(
    conversationId: number,
    userId: number,
    limit = 50,
    beforeId?: number,
  ) {
    await this.ensureConversationAccess(conversationId, userId);

    const safeLimit = Math.min(Math.max(limit || 50, 1), 100);

    const messages = await this.messageRepository.find({
      where: {
        conversationId,
        ...(beforeId ? { id: LessThan(beforeId) } : {}),
      },
      order: { id: 'DESC' },
      take: safeLimit,
    });

    return messages.reverse();
  }

  // Add a real-time message broadcasting
async sendMessage(
  conversationId: number,
  user: AuthenticatedUser,
  message: string,
) {
  await this.ensureConversationAccess(
    conversationId,
    user.userId,
  );

  if (
    typeof message !== 'string' ||
    message.trim().length === 0
  ) {
    throw new BadRequestException('Message cannot be empty.');
  }

  const cleanMessage = message.trim();

  if (cleanMessage.length > 5000) {
    throw new BadRequestException(
      'Message cannot exceed 5000 characters.',
    );
  }

  const newMessage = this.messageRepository.create({
    conversationId,
    senderId: user.userId,
    message: cleanMessage,
  });

  // 1. Save message in PostgreSQL.
  const savedMessage = await this.messageRepository.save(newMessage);

  // 2. Update conversation timestamp.
  await this.conversationRepository.update(
    conversationId,
    { updatedAt: new Date() },
  );

  // 3. Broadcast saved message to conversation participants.
  this.ChatGateway.sendToConversation(
    conversationId,
    savedMessage,
  );
  // 4. Find all participants except the sender.
const participants = await this.participantRepository.find({
  where: { conversationId },
});

const recipients = participants.filter(
  (participant) => participant.userId !== user.userId,
);

// 5. Create and send notifications to other participants.
await Promise.all(
  recipients.map((participant) =>
    this.notificationsService.createAndSend({
      userId: participant.userId,
      title: 'New chat message',
      message: 'You received a new message in your chat.',
      type: NotificationType.CHAT_MESSAGE,
      referenceId: conversationId,
      referenceType: 'CHAT_CONVERSATION',
    }),
  ),
);

  // 6. Return saved message.
  return savedMessage;
}


  async markAsRead(conversationId: number, userId: number) {
    await this.ensureConversationAccess(conversationId, userId);

    await this.participantRepository.update(
      { conversationId, userId },
      { lastReadAt: new Date() },
    );

    return { message: 'Conversation marked as read.' };
  }

  async joinAsSuperAdmin(
    conversationId: number,
    user: AuthenticatedUser,
  ) {
    if (user.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Only Super Admin can join a conversation using this endpoint.',
      );
    }

    const conversation = await this.conversationRepository.findOne({
      where: { id: conversationId },
    });

    if (!conversation) {
      throw new NotFoundException('Conversation not found.');
    }

    const admin = await this.userRepository.findOne({
      where: {
        id: user.userId,
        role: Role.SUPER_ADMIN,
        isActive: true,
      },
    });

    if (!admin) {
      throw new ForbiddenException('Your account is not active.');
    }

    await this.ensureParticipant(
      conversationId,
      user.userId,
      Role.SUPER_ADMIN,
    );

    return {
      message: 'You have joined the conversation.',
      conversationId,
    };
  }
}
