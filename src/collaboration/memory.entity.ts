import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  type Relation,
} from 'typeorm';
import { BaseRecord } from '../database/base.entity.js';
import { TripMember } from '../trips/trip-member.entity.js';
import { Trip } from '../trips/trip.entity.js';

@Entity('trip_memories')
@Index(['tripId', 'createdAt'])
export class TripMemory extends BaseRecord {
  @Column({ type: 'uuid' }) tripId!: string;
  @ManyToOne(() => Trip, { onDelete: 'CASCADE' })
  @JoinColumn()
  trip!: Relation<Trip>;
  @Column({ type: 'uuid' }) memberId!: string;
  @ManyToOne(() => TripMember, { onDelete: 'CASCADE' })
  @JoinColumn()
  member!: Relation<TripMember>;
  @Column({ type: 'smallint' }) day!: number;
  @Column({ type: 'text' }) text!: string;
  @Column({ type: 'boolean', default: false }) shared!: boolean;
  @Column({ type: 'text', nullable: true }) photo!: string | null;
}
