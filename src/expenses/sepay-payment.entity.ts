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

import { Settlement } from './settlement.entity.js';

@Entity('sepay_payments')
@Index(['code'], { unique: true })
@Index(['tripId', 'fromMemberId', 'toMemberId'])
@Check('"amount" > 0')
export class SepayPayment extends BaseRecord {
  @Column({ type: 'text' })
  code!: string;
  @Column({ type: 'text' })
  account!: string;
  @Column({ type: 'timestamptz' })
  expiresAt!: Date;
  @Column({ type: 'uuid', nullable: true })
  settlementId!: string | null;
  @ManyToOne(() => Settlement, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn()
  settlement!: Relation<Settlement> | null;
  @Column({ type: 'uuid' })
  tripId!: string;

  @ManyToOne(() => Trip, { onDelete: 'CASCADE' })
  @JoinColumn()
  trip!: Relation<Trip>;

  @Column({ type: 'uuid' })
  fromMemberId!: string;

  @ManyToOne(() => TripMember, MEMBER_MONEY_FK)
  @JoinColumn()
  fromMember!: Relation<TripMember>;

  @Column({ type: 'uuid' })
  toMemberId!: string;

  @ManyToOne(() => TripMember, MEMBER_MONEY_FK)
  @JoinColumn()
  toMember!: Relation<TripMember>;

  /** Theo đồng. */
  @Column({ type: 'bigint', transformer: moneyTransformer })
  amount!: number;
}
