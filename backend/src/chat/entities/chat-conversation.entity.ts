import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

@Entity('chat_conversations')
@Index(
  'UQ_chat_conversations_candidate_company',
  ['candidateId', 'companyId'],
  { unique: true },
)
@Index('IDX_chat_conversations_company', ['companyId'])
@Index('IDX_chat_conversations_candidate', ['candidateId'])
export class ChatConversation {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'integer' })
  candidateId: number;

  @Column({ type: 'integer' })
  companyId: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
