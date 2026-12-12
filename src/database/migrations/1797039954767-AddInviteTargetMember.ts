import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddInviteTargetMember1797039954767 implements MigrationInterface {
  name = 'AddInviteTargetMember1797039954767';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "trip_invites" ADD "target_member_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "trip_invites" ADD CONSTRAINT "FK_734f752474d0f3dbbb14266767c" FOREIGN KEY ("target_member_id") REFERENCES "trip_members"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "trip_invites" DROP CONSTRAINT "FK_734f752474d0f3dbbb14266767c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "trip_invites" DROP COLUMN "target_member_id"`,
    );
  }
}
