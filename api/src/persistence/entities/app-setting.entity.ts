import { Column, Entity, PrimaryColumn } from 'typeorm';

// Small runtime-editable settings: the lockout flag (league status §5) and
// the transactions backfill marker.
@Entity('app_setting')
export class AppSetting {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  key!: string;

  @Column({ type: 'json' })
  value!: unknown;

  @Column({ type: 'datetime' })
  updatedAt!: Date;
}
