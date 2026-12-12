import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBankInfoAndExpenseItem1797040139130 implements MigrationInterface {
  name = 'AddBankInfoAndExpenseItem1797040139130';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" ADD "bank_bin" character(6)`);
    await queryRunner.query(
      `ALTER TABLE "users" ADD "bank_account_number" character varying(19)`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "bank_account_name" character varying(50)`,
    );
    await queryRunner.query(
      `ALTER TABLE "expenses" ADD "itinerary_item_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD CONSTRAINT "chk_users_bank_complete" CHECK (("bank_bin" IS NULL) = ("bank_account_number" IS NULL) AND ("bank_bin" IS NULL) = ("bank_account_name" IS NULL))`,
    );
    await queryRunner.query(
      `ALTER TABLE "expenses" ADD CONSTRAINT "FK_15bbb642613b56890cbdbd116cb" FOREIGN KEY ("itinerary_item_id") REFERENCES "itinerary_items"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "expenses" DROP CONSTRAINT "FK_15bbb642613b56890cbdbd116cb"`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" DROP CONSTRAINT "chk_users_bank_complete"`,
    );
    await queryRunner.query(
      `ALTER TABLE "expenses" DROP COLUMN "itinerary_item_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" DROP COLUMN "bank_account_name"`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" DROP COLUMN "bank_account_number"`,
    );
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "bank_bin"`);
  }
}
