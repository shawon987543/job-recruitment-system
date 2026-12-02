import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

export enum ChatConversationType {
  CANDIDATE_COMPANY = 'CANDIDATE_COMPANY',
  SUPER_ADMIN_COMPANY = 'SUPER_ADMIN_COMPANY',
}

@Entity('chat_conversations')
@Index(
  'UQ_chat_conversations_candidate_company',
  ['candidateId', 'companyId'],
  {
    unique: true,
    where: `"type" = 'CANDIDATE_COMPANY'`,
  },
)
@Index(
  'UQ_chat_conversations_super_admin_company',
  ['companyId'],
  {
    unique: true,
    where: `"type" = 'SUPER_ADMIN_COMPANY'`,
  },
)
@Index('IDX_chat_conversations_company', ['companyId'])
@Index('IDX_chat_conversations_candidate', ['candidateId'])
export class ChatConversation {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({
    type: 'enum',
    enum: ChatConversationType,
    enumName: 'chat_conversations_type_enum',
    default: ChatConversationType.CANDIDATE_COMPANY,
  })
  type: ChatConversationType;

  @Column({ type: 'integer', nullable: true })
  candidateId: number | null;

  @Column({ type: 'integer' })
  companyId: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
