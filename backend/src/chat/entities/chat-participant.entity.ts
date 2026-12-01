import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

import { Role } from '../../common/enums/role.enum';

@Entity('chat_participants')
@Index(
  'UQ_chat_participants_conversation_user',
  ['conversationId', 'userId'],
  { unique: true },
)
@Index('IDX_chat_participants_user', ['userId'])
export class ChatParticipant {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'integer' })
  conversationId: number;

  @Column({ type: 'integer' })
  userId: number;

  @Column({
    type: 'enum',
    enum: Role,
    enumName: 'users_role_enum',
  })
  role: Role;

  @Column({ type: 'timestamptz', nullable: true })
  lastReadAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  joinedAt: Date;
}
