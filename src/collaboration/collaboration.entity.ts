import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  type Relation,
} from 'typeorm';
import { BaseRecord } from '../database/base.entity.js';
import { Trip } from '../trips/trip.entity.js';
import { TripMember } from '../trips/trip-member.entity.js';

abstract class TripRecord extends BaseRecord {
  @Column({ type: 'uuid' }) tripId!: string;
  @ManyToOne(() => Trip, { onDelete: 'CASCADE' })
  @JoinColumn()
  trip!: Relation<Trip>;
  @Column({ type: 'uuid' }) memberId!: string;
  @ManyToOne(() => TripMember, { onDelete: 'CASCADE' })
  @JoinColumn()
  member!: Relation<TripMember>;
}
@Entity('trip_polls')
@Index(['tripId', 'createdAt'])
export class Poll extends TripRecord {
  @Column({ type: 'text' }) title!: string;
  @Column({ type: 'jsonb' }) choices!: string[];
  @Column({ type: 'jsonb', default: {} }) ballots!: Record<string, number>;
  @Column({ type: 'timestamptz', nullable: true }) deadline!: Date | null;
  @Column({ type: 'integer', nullable: true }) decision!: number | null;
}
@Entity('trip_notices')
@Index(['memberId', 'createdAt'])
export class Notice extends TripRecord {
  @Column({ type: 'text' }) text!: string;
  @Column({ type: 'text' }) screen!: 'trip' | 'polls' | 'fund' | 'members';
  @Column({ type: 'timestamptz', nullable: true }) readAt!: Date | null;
}
