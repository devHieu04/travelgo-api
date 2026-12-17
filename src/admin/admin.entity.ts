import { Column, Entity, JoinColumn, ManyToOne, type Relation } from 'typeorm';
import { BaseRecord } from '../database/base.entity.js';
import { Place } from '../places/place.entity.js';
import { User } from '../users/user.entity.js';

@Entity('place_reports')
export class PlaceReport extends BaseRecord {
  @Column({ type: 'uuid' }) placeId!: string;
  @ManyToOne(() => Place, { onDelete: 'CASCADE' })
  @JoinColumn()
  place!: Relation<Place>;
  @Column({ type: 'uuid' }) userId!: string;
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn()
  user!: Relation<User>;
  @Column({ type: 'text' }) reason!: string;
  @Column({ type: 'timestamptz', nullable: true }) resolvedAt!: Date | null;
}
@Entity('admin_audit')
export class AdminAudit extends BaseRecord {
  @Column({ type: 'text' }) actor!: string;
  @Column({ type: 'text' }) action!: string;
  @Column({ type: 'text' }) target!: string;
  @Column({ type: 'jsonb' }) changes!: Record<string, unknown>;
}
