import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';



import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { User } from '../users/entities/user.entity';
import { Company } from '../companies/entities/company.entity';
import { ChatParticipant } from './entities/chat-participant.entity';
import { ChatConversation } from './entities/chat-conversation.entity';

import { Role } from '../common/enums/role.enum';
import { CompanyStatus } from '../common/enums/company-status.enum';

interface JwtPayload {
  sub: number;
  email: string;
  role: string;
}

interface JoinConversationPayload {
  conversationId: number;
}

@WebSocketGateway({
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:3001',
    credentials: true,
  },
})
export class ChatGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,

    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,

    @InjectRepository(Company)
    private readonly companiesRepository: Repository<Company>,

    @InjectRepository(ChatParticipant)
    private readonly participantsRepository: Repository<ChatParticipant>,

    @InjectRepository(ChatConversation)
    private readonly conversationsRepository: Repository<ChatConversation>,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = client.handshake.auth?.token;

      if (!token || typeof token !== 'string') {
        client.disconnect(true);
        return;
      }

      const secret = this.configService.get<string>('JWT_ACCESS_SECRET');

      if (!secret) {
        throw new Error('JWT_ACCESS_SECRET is not configured');
      }

      const payload = await this.jwtService.verifyAsync<JwtPayload>(
        token,
        { secret },
      );

      if (!payload.sub || !payload.email || !payload.role) {
        client.disconnect(true);
        return;
      }

      const user = await this.usersRepository.findOne({
        where: { id: payload.sub },
      });

      if (!user || !user.isActive || user.email !== payload.email) {
        client.disconnect(true);
        return;
      }

      // Verify company approval for company admins.
      if (user.role === Role.COMPANY_ADMIN) {
        if (!user.companyId) {
          client.disconnect(true);
          return;
        }

        const company = await this.companiesRepository.findOne({
          where: { id: user.companyId },
        });

        if (
          !company ||
          !company.isActive ||
          company.status !== CompanyStatus.APPROVED
        ) {
          client.disconnect(true);
          return;
        }
      }

      // Use database identity, not client-supplied identity.
      client.data.user = {
        userId: user.id,
        email: user.email,
        role: user.role,
        companyId: user.companyId ?? null,
      };

      await client.join(`user:${user.id}`);

      console.log(`Chat socket connected: user ${user.id}`);
    } catch (error) {
      console.error('Chat socket authentication failed:', error);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    const userId = client.data?.user?.userId;

    if (userId) {
      console.log(`Chat socket disconnected: user ${userId}`);
    }
  }

  // A user can join only a conversation where they are a participant.
 @SubscribeMessage('chat:conversation:join')
async handleJoinConversation(
  @ConnectedSocket() client: Socket,
  @MessageBody() payload: JoinConversationPayload,
): Promise<void> {
  const user = client.data?.user;
  const userId = user?.userId;
  const conversationId = Number(payload?.conversationId);

  if (
    !userId ||
    !Number.isInteger(conversationId) ||
    conversationId <= 0
  ) {
    client.emit('chat:error', {
      message: 'Invalid conversation request.',
    });
    return;
  }

  const conversation = await this.conversationsRepository.findOne({
    where: { id: conversationId },
  });

  if (!conversation) {
    client.emit('chat:error', {
      message: 'Conversation not found.',
    });
    return;
  }

  // Extra security for Super Admin-company conversations.
  if (conversation.type === 'SUPER_ADMIN_COMPANY') {
    if (user.role !== Role.SUPER_ADMIN) {
      if (
        user.role !== Role.COMPANY_ADMIN ||
        user.companyId !== conversation.companyId
      ) {
        client.emit('chat:error', {
          message: 'You cannot access this company conversation.',
        });
        return;
      }
    }
  }

  const participant = await this.participantsRepository.findOne({
    where: {
      conversationId,
      userId,
    },
  });

  if (!participant) {
    client.emit('chat:error', {
      message: 'You are not a participant in this conversation.',
    });
    return;
  }

  await client.join(`conversation:${conversationId}`);

  client.emit('chat:conversation:joined', {
    conversationId,
  });

  console.log(
    `User ${userId} joined chat conversation ${conversationId}`,
  );
}

  @SubscribeMessage('chat:conversation:leave')
  handleLeaveConversation(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: JoinConversationPayload,
  ): void {
    const conversationId = Number(payload?.conversationId);

    if (
      !client.data?.user?.userId ||
      !Number.isInteger(conversationId) ||
      conversationId <= 0
    ) {
      return;
    }

    client.leave(`conversation:${conversationId}`);
  }

  // Called after ChatService successfully saves a message.
  sendToConversation(
    conversationId: number,
    message: unknown,
  ): void {
    this.server
      .to(`conversation:${conversationId}`)
      .emit('chat:message:new', message);
  }
}
