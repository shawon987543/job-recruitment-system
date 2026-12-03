import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ChatConversation } from './entities/chat-conversation.entity';
import { ChatParticipant } from './entities/chat-participant.entity';
import { ChatMessage } from './entities/chat-message.entity';

import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { ChatGateway } from './chat.gateway';

import { Application } from '../applications/entities/application.entity';
import { Job } from '../jobs/entities/job.entity';
import { User } from '../users/entities/user.entity';
import { Company } from '../companies/entities/company.entity';
import { CandidateProfile } from '../candidate-profile/entities/candidate-profile.entity';
import { AuthModule } from '../auth/auth.module';

import { NotificationsModule } from '../notifications/notifications.module';

import { ChatConversationApplication } from './entities/chat-conversation-application.entity';
import { CloudinaryModule } from '../cloudinary/cloudinary.module';

@Module({
  imports: [
    AuthModule,
    NotificationsModule,
    CloudinaryModule,

    TypeOrmModule.forFeature([
        ChatConversation,
        ChatConversationApplication,
        ChatParticipant,
        ChatMessage,
        Application,
        Job,
        User,
        Company,
        CandidateProfile,
    ]),
  ],
  controllers: [ChatController],
  providers: [ChatService, ChatGateway],
  exports: [ChatService, ChatGateway],
})
export class ChatModule {}
