import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  Index,
} from 'typeorm';

@Entity('chat_conversation_applications')
@Index(
  'UQ_chat_conversation_applications_application',
  ['applicationId'],
  { unique: true },
)
@Index(
  'IDX_chat_conversation_applications_conversation',
  ['conversationId'],
)
export class ChatConversationApplication {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'integer' })
  conversationId: number;

  @Column({ type: 'integer' })
  applicationId: number;
}
