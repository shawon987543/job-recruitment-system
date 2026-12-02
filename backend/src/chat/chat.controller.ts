import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';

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
