import {
    BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
} from '@nestjs/common';

import { UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { ChatService } from './chat.service';
import { SendMessageDto } from './dto/send-message.dto';

import { JwtAuthGuard } from '../auth/guards/jwt.auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { Role } from '../common/enums/role.enum';

@Controller('chat')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ChatController {
  constructor(
    private readonly chatService: ChatService,
  ) {}

  // Candidate or company admin opens an application conversation.
  @Post('applications/:applicationId/conversation')
  @Roles(Role.CANDIDATE, Role.COMPANY_ADMIN)
  getOrCreateConversation(
    @Param('applicationId', ParseIntPipe) applicationId: number,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.chatService.getOrCreateConversation(
      applicationId,
      user,
    );
  }

  @Post('companies/:companyId/conversation')
  @Roles(Role.CANDIDATE)
  getOrCreateCompanyConversation(
    @Param('companyId', ParseIntPipe) companyId: number,
    @CurrentUser() user: AuthenticatedUser,
  ){
    return this.chatService.getOrCreateCompanyConversation(
      companyId,
      user,
    );
  }

  @Post('companies/:companyId/super-admin-conversation')
  @Roles(Role.SUPER_ADMIN)
  getOrCreateSuperAdminCompanyConversation(
  @Param('companyId', ParseIntPipe) companyId: number,
  @CurrentUser() user: AuthenticatedUser,
  ) {
  return this.chatService.getOrCreateSuperAdminCompanyConversation(
    companyId,
    user,
    );
  }

  // Company Admin starts a conversation with Super Admin.
  @Post('company/super-admin-conversation')
  @Roles(Role.COMPANY_ADMIN)
  getOrCreateCompanyAdminSuperAdminConversation(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.chatService.getOrCreateCompanyAdminSuperAdminConversation(
      user,
    );
  }

  // List conversations where the current user is a participant.
  @Get('conversations')
  @Roles(
    Role.CANDIDATE,
    Role.COMPANY_ADMIN,
    Role.SUPER_ADMIN,
  )
  getMyConversations(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.chatService.getMyConversations(user.userId);
  }

  // Retrieve conversation messages.
  @Get('conversations/:id/messages')
  @Roles(
    Role.CANDIDATE,
    Role.COMPANY_ADMIN,
    Role.SUPER_ADMIN,
  )
  getMessages(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthenticatedUser,
    @Query('limit') limit?: string,
    @Query('beforeId') beforeId?: string,
  ) {
    return this.chatService.getMessages(
      id,
      user.userId,
      limit ? Number(limit) : 50,
      beforeId ? Number(beforeId) : undefined,
    );
  }

  // Send a message.
  @Post('conversations/:id/messages')
  @Roles(
    Role.CANDIDATE,
    Role.COMPANY_ADMIN,
    Role.SUPER_ADMIN,
  )
  sendMessage(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SendMessageDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.chatService.sendMessage(
      id,
      user,
      dto.message,
    );
  }

    // Upload a private chat attachment.
  @Post('conversations/:id/attachments')
  @Roles(
    Role.CANDIDATE,
    Role.COMPANY_ADMIN,
    Role.SUPER_ADMIN,
  )
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        fileSize: 10 * 1024 * 1024,
      },
      fileFilter: (req, file, callback) => {
        const allowedMimeTypes = [
          'application/pdf',
          'application/msword',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.ms-excel',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'application/vnd.ms-powerpoint',
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          'text/plain',
          'text/csv',
          'image/jpeg',
          'image/png',
          'image/webp',
        ];

        if (!allowedMimeTypes.includes(file.mimetype)) {
          return callback(
            new BadRequestException('Unsupported attachment file type.'),
            false,
          );
        }

        callback(null, true);
      },
    }),
  )
  uploadAttachment(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
    @Body('message') message?: string,
  ) {
    if (!file) {
      throw new BadRequestException('Attachment file is required.');
    }

    return this.chatService.sendAttachment(
      id,
      user,
      file,
      message,
    );
  }

  // Generate a protected, temporary attachment download URL.
  @Get('conversations/:id/messages/:messageId/attachment')
  @Roles(
    Role.CANDIDATE,
    Role.COMPANY_ADMIN,
    Role.SUPER_ADMIN,
  )
  getAttachmentDownloadUrl(
    @Param('id', ParseIntPipe) id: number,
    @Param('messageId', ParseIntPipe) messageId: number,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.chatService.getAttachmentDownloadUrl(
      id,
      messageId,
      user.userId,
    );
  }

  // Mark a conversation as read.
  @Patch('conversations/:id/read')
  @Roles(
    Role.CANDIDATE,
    Role.COMPANY_ADMIN,
    Role.SUPER_ADMIN,
  )
  markAsRead(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.chatService.markAsRead(id, user.userId);
  }

  // Super Admin explicitly joins a conversation.
  @Post('conversations/:id/join-as-super-admin')
  @Roles(Role.SUPER_ADMIN)
  joinAsSuperAdmin(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.chatService.joinAsSuperAdmin(id, user);
  }
}
