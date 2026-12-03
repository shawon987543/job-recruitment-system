import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

@Entity('chat_messages')
@Index('IDX_chat_messages_conversation_created', [
  'conversationId',
  'createdAt',
])
export class ChatMessage {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'integer' })
  conversationId: number;

  @Column({ type: 'integer' })
  senderId: number;

  @Column({ type: 'text', nullable: true })
  message: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  attachmentPublicId: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  attachmentName: string | null;

  @Column({ type: 'varchar', length: 150, nullable: true })
  attachmentMimeType: string | null;

  @Column({ type: 'integer', nullable: true })
  attachmentSize: number | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  attachmentFormat: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
