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

import {
  ChatConversation,
  ChatConversationType,
} from './entities/chat-conversation.entity';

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

import { CloudinaryService } from '../cloudinary/cloudinary.service';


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
    private readonly cloudinaryService: CloudinaryService,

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

    const account = await this.userRepository.findOne({
      where: {
        id: userId,
        isActive: true,
      },
    });

    if (!account) {
      throw new ForbiddenException('Your account is inactive.');
    }

    // Additional security for Super Admin-company conversations.
    if (
      conversation.type === ChatConversationType.SUPER_ADMIN_COMPANY
    ) {
      if (account.role === Role.SUPER_ADMIN) {
        return conversation;
      }

      if (
        account.role !== Role.COMPANY_ADMIN ||
        account.companyId !== conversation.companyId
      ) {
        throw new ForbiddenException(
          'You cannot access this company conversation.',
        );
      }

      const company = await this.companyRepository.findOne({
        where: {
          id: conversation.companyId,
          isActive: true,
          status: CompanyStatus.APPROVED,
        },
      });

      if (!company) {
        throw new ForbiddenException(
          'This company is not currently available.',
        );
      }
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


  /**
   * Super Admin starts or opens one shared conversation with a company.
   * All active Company Admins of that company become participants.
   */
  async getOrCreateSuperAdminCompanyConversation(
    companyId: number,
    user: AuthenticatedUser,
  ) {
    if (user.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException(
        'Only Super Admin can start this conversation.',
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

    let conversation = await this.conversationRepository.findOne({
      where: {
        companyId: company.id,
        type: ChatConversationType.SUPER_ADMIN_COMPANY,
      },
    });

    if (!conversation) {
      try {
        conversation = await this.conversationRepository.save(
          this.conversationRepository.create({
            type: ChatConversationType.SUPER_ADMIN_COMPANY,
            candidateId: null,
            companyId: company.id,
          }),
        );
      } catch (error) {
        // Another request may have created the conversation simultaneously.
        conversation = await this.conversationRepository.findOne({
          where: {
            companyId: company.id,
            type: ChatConversationType.SUPER_ADMIN_COMPANY,
          },
        });

        if (!conversation) {
          throw error;
        }
      }
    }

    // Add the Super Admin as a participant.
    await this.ensureParticipant(
      conversation.id,
      user.userId,
      Role.SUPER_ADMIN,
    );

    // Add every active Company Admin belonging to this company.
    const companyAdmins = await this.userRepository.find({
      where: {
        companyId: company.id,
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
   * Company Admin starts or opens the shared conversation with Super Admin.
   * Active Super Admins become participants in the company conversation.
   */
  async getOrCreateCompanyAdminSuperAdminConversation(
    user: AuthenticatedUser,
  ) {
    if (user.role !== Role.COMPANY_ADMIN || user.companyId === null) {
      throw new ForbiddenException(
        'Only a Company Admin can start this conversation.',
      );
    }

    const company = await this.companyRepository.findOne({
      where: {
        id: user.companyId,
        isActive: true,
        status: CompanyStatus.APPROVED,
      },
    });

    if (!company) {
      throw new NotFoundException(
        'Company not found or is not currently available.',
      );
    }

    let conversation = await this.conversationRepository.findOne({
      where: {
        companyId: company.id,
        type: ChatConversationType.SUPER_ADMIN_COMPANY,
      },
    });

    if (!conversation) {
      try {
        conversation = await this.conversationRepository.save(
          this.conversationRepository.create({
            type: ChatConversationType.SUPER_ADMIN_COMPANY,
            candidateId: null,
            companyId: company.id,
          }),
        );
      } catch (error) {
        // Another request may have created the conversation simultaneously.
        conversation = await this.conversationRepository.findOne({
          where: {
            companyId: company.id,
            type: ChatConversationType.SUPER_ADMIN_COMPANY,
          },
        });

        if (!conversation) {
          throw error;
        }
      }
    }

    await this.ensureParticipant(
      conversation.id,
      user.userId,
      Role.COMPANY_ADMIN,
    );

    const superAdmins = await this.userRepository.find({
      where: {
        role: Role.SUPER_ADMIN,
        isActive: true,
      },
    });

    for (const admin of superAdmins) {
      await this.ensureParticipant(
        conversation.id,
        admin.id,
        Role.SUPER_ADMIN,
      );
    }

    return conversation;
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

    const results = await Promise.all(
      conversations.map(async (conversation) => {
        const candidateId = conversation.candidateId;
        const [
          applicationLinks,
          company,
          candidate,
          candidateProfile,
          lastMessage,
          currentParticipant,
        ] = await Promise.all([
          this.conversationApplicationRepository.find({
            where: { conversationId: conversation.id },
            order: { id: 'ASC' },
          }),

          this.companyRepository.findOne({
            where: { id: conversation.companyId },
          }),

          candidateId !== null
            ? this.userRepository.findOne({
                where: { id: candidateId },
              })
            : Promise.resolve(null),

          candidateId !== null
            ? this.candidateProfileRepository.findOne({
                where: {
                  user: { id: candidateId },
                },
              })
            : Promise.resolve(null),

          this.messageRepository.findOne({
            where: { conversationId: conversation.id },
            order: { id: 'DESC' },
          }),

          this.participantRepository.findOne({
            where: {
              conversationId: conversation.id,
              userId,
            },
          }),
        ]);

        // Load all applications linked to this conversation.
        const applications = await Promise.all(
          applicationLinks.map(async (link) => {
            const application = await this.applicationRepository.findOne({
              where: { id: link.applicationId },
            });

            if (!application) {
              return null;
            }

            const job = await this.jobRepository.findOne({
              where: { id: application.jobId },
            });

            return {
              id: application.id,
              status: application.status,
              appliedAt: application.appliedAt,
              job: job
                ? {
                    id: job.id,
                    title: job.title,
                    location: job.location,
                    jobType: job.jobType,
                  }
                : null,
            };
          }),
        );

        const validApplications = applications.filter(
          (application) => application !== null,
        );

        // Keep the first linked application for frontend compatibility.
        const primaryApplication = validApplications[0] ?? null;
        const primaryJob = primaryApplication?.job ?? null;

        const unreadQuery = this.messageRepository
          .createQueryBuilder('message')
          .where('message.conversationId = :conversationId', {
            conversationId: conversation.id,
          })
          .andWhere('message.senderId != :userId', { userId });

        if (currentParticipant?.lastReadAt) {
          unreadQuery.andWhere(
            'message.createdAt > :lastReadAt',
            { lastReadAt: currentParticipant.lastReadAt },
          );
        }

        const unreadCount = await unreadQuery.getCount();

        return {
          id: conversation.id,
          type: conversation.type,
          applicationId: primaryApplication?.id ?? null,
          jobId: primaryJob?.id ?? null,
          candidateId: conversation.candidateId,
          companyId: conversation.companyId,
          createdAt: conversation.createdAt,
          updatedAt: conversation.updatedAt,

          candidate: candidate
            ? {
                id: candidate.id,
                name: candidate.name,
                email: candidate.email,
                profilePictureUrl:
                  candidateProfile?.profilePictureUrl ?? null,
              }
            : null,

          company: company
            ? {
                id: company.id,
                name: company.name,
              }
            : null,

          job: primaryJob,

          application: primaryApplication
            ? {
                id: primaryApplication.id,
                status: primaryApplication.status,
                appliedAt: primaryApplication.appliedAt,
              }
            : null,

          applications: validApplications,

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

    return results;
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

  async sendAttachment(
    conversationId: number,
    user: AuthenticatedUser,
    file: Express.Multer.File,
    message?: string,
  ) {
    // 1. Verify conversation access.
    await this.ensureConversationAccess(conversationId, user.userId);

    if (!file || !file.buffer) {
      throw new BadRequestException('Attachment file is required.');
    }

    // 2. Validate file size (maximum 10 MB).
    const maxSize = 10 * 1024 * 1024;

    if (file.size > maxSize) {
      throw new BadRequestException('File size cannot exceed 10 MB.');
    }

    // 3. Validate extension and MIME type.
    const allowedFiles: Record<string, string> = {
      '.pdf': 'application/pdf',
      '.doc': 'application/msword',
      '.docx':
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      '.xls': 'application/vnd.ms-excel',
      '.xlsx':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      '.ppt': 'application/vnd.ms-powerpoint',
      '.pptx':
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      '.txt': 'text/plain',
      '.csv': 'text/csv',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
    };

    const originalName = file.originalname
      .split(/[\\/]/)
      .pop() || 'attachment';

    const extension = originalName
      .slice(originalName.lastIndexOf('.'))
      .toLowerCase();

    if (
      !allowedFiles[extension] ||
      allowedFiles[extension] !== file.mimetype
    ) {
      throw new BadRequestException(
        'Unsupported file type or mismatched file extension.',
      );
    }

    // 4. Validate optional message.
    const cleanMessage = message?.trim() || null;

    if (cleanMessage && cleanMessage.length > 5000) {
      throw new BadRequestException(
        'Message cannot exceed 5000 characters.',
      );
    }

    // 5. Sanitize filename.
    const safeFileName = originalName
      .replace(/[^\w.\- ()]/g, '_')
      .slice(0, 255);

    // 6. Upload as a private authenticated Cloudinary asset.
    const uploadResult = await this.cloudinaryService.uploadPrivateFile(
      file,
      'chat/attachments',
    );

    // 7. Save attachment message.
    const newMessage = this.messageRepository.create({
      conversationId,
      senderId: user.userId,
      message: cleanMessage,
      attachmentPublicId: uploadResult.public_id,
      attachmentName: safeFileName,
      attachmentMimeType: file.mimetype,
      attachmentSize: file.size,
      attachmentFormat: extension.substring(1),
    });

    const savedMessage = await this.messageRepository.save(newMessage);

    // 8. Update conversation timestamp.
    await this.conversationRepository.update(
      conversationId,
      { updatedAt: new Date() },
    );

    // 9. Broadcast to conversation participants.
    this.ChatGateway.sendToConversation(
      conversationId,
      savedMessage,
    );

    // 10. Notify other participants.
    const participants = await this.participantRepository.find({
      where: { conversationId },
    });

    const recipients = participants.filter(
      (participant) => participant.userId !== user.userId,
    );

    await Promise.all(
      recipients.map((participant) =>
        this.notificationsService.createAndSend({
          userId: participant.userId,
          title: 'New chat attachment',
          message: 'You received a new file in your chat.',
          type: NotificationType.CHAT_MESSAGE,
          referenceId: conversationId,
          referenceType: 'CHAT_CONVERSATION',
        }),
      ),
    );

    return savedMessage;
  }

  async getAttachmentDownloadUrl(
    conversationId: number,
    messageId: number,
    userId: number,
  ) {
    // Verify the requester is allowed to access this conversation.
    await this.ensureConversationAccess(conversationId, userId);

    // Find the attachment message in this conversation.
    const chatMessage = await this.messageRepository.findOne({
      where: {
        id: messageId,
        conversationId,
      },
    });

    if (!chatMessage) {
      throw new NotFoundException('Message not found.');
    }

    if (
      !chatMessage.attachmentPublicId ||
      !chatMessage.attachmentFormat
    ) {
      throw new NotFoundException('Attachment not found.');
    }

    // Generate a five-minute authenticated download URL.
    const url = this.cloudinaryService.generatePrivateDownloadUrl(
      chatMessage.attachmentPublicId,
      chatMessage.attachmentFormat,
    );

    return {
      url,
      fileName: chatMessage.attachmentName,
      mimeType: chatMessage.attachmentMimeType,
      size: chatMessage.attachmentSize,
    };
  }

  async markAsRead(conversationId: number, userId: number) {
  await this.ensureConversationAccess(conversationId, userId);

  await this.participantRepository
    .createQueryBuilder()
    .update()
    .set({
      lastReadAt: () => 'CURRENT_TIMESTAMP',
    })
    .where('"conversationId" = :conversationId', { conversationId })
    .andWhere('"userId" = :userId', { userId })
    .execute();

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
