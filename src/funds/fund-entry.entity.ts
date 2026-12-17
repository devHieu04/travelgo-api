import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  type Relation,
} from 'typeorm';
import { BaseRecord } from '../database/base.entity.js';
import { MEMBER_MONEY_FK } from '../database/relation-options.js';
import { moneyTransformer } from '../database/transformers.js';
import { TripMember } from '../trips/trip-member.entity.js';
import { Trip } from '../trips/trip.entity.js';

export const actions = [
  'open',
  'due',
  'deposit',
  'sandbox',
  'approve',
  'reject',
  'spend',
  'reverse',
  'close',
] as const;
export type Action = (typeof actions)[number];

// One append-only journal per trip. Decisions and corrections reference their original entry.
@Entity('fund_entries')
@Index(['tripId', 'sequence'], { unique: true })
@Check('"amount" >= 0')
export class FundEntry extends BaseRecord {
  @Column({ type: 'uuid' }) tripId!: string;
  @ManyToOne(() => Trip, { onDelete: 'CASCADE' })
  @JoinColumn()
  trip!: Relation<Trip>;
  @Column({ type: 'int' }) sequence!: number;
  @Column({ type: 'text' }) action!: Action;
  @Column({ type: 'uuid' }) actorId!: string;
  @ManyToOne(() => TripMember, MEMBER_MONEY_FK)
  @JoinColumn()
  actor!: Relation<TripMember>;
  @Column({ type: 'uuid' }) memberId!: string;
  @ManyToOne(() => TripMember, MEMBER_MONEY_FK)
  @JoinColumn()
  member!: Relation<TripMember>;
  @Column({ type: 'bigint', transformer: moneyTransformer }) amount!: number;
  @Column({ type: 'text' }) note!: string;
  @Column({ type: 'date', nullable: true }) deadline!: string | null;
  @Column({ type: 'uuid', nullable: true }) originalId!: string | null;
  @ManyToOne(() => FundEntry, {
    nullable: true,
    onDelete: 'NO ACTION',
    deferrable: 'INITIALLY DEFERRED',
  })
  @JoinColumn()
  original!: Relation<FundEntry> | null;
  @Column({ type: 'text', unique: true, nullable: true }) code!: string | null;
  @Column({ type: 'text', unique: true, nullable: true }) transactionId!:
    string | null;
  @Column({ type: 'text', nullable: true }) account!: string | null;
  @Column({ type: 'timestamptz', nullable: true }) expiresAt!: Date | null;
  @Column({ type: 'jsonb', nullable: true }) participants!: string[] | null;
}
