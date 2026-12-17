import { MigrationInterface, QueryRunner } from "typeorm";

export class SepaySandbox1797520285050 implements MigrationInterface {
    name = 'SepaySandbox1797520285050'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "sepay_payments" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "code" text NOT NULL, "account" text NOT NULL, "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, "settlement_id" uuid, "trip_id" uuid NOT NULL, "from_member_id" uuid NOT NULL, "to_member_id" uuid NOT NULL, "amount" bigint NOT NULL, CONSTRAINT "CHK_2683d2ee0a911b62e24b94f714" CHECK ("amount" > 0), CONSTRAINT "PK_5d22f429a4de44d993ed9e6a7ea" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_0deac9e4cd46b4ccabe8f6ede8" ON "sepay_payments"  ("trip_id", "from_member_id", "to_member_id") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_84ca4a9c83525db25de71b9b24" ON "sepay_payments"  ("code") `);
        await queryRunner.query(`ALTER TABLE "settlements" ADD "sepay_transaction_id" text`);
        await queryRunner.query(`ALTER TABLE "settlements" ADD CONSTRAINT "UQ_bbdb8403967f1000eaf5e47fb4e" UNIQUE ("sepay_transaction_id")`);
        await queryRunner.query(`ALTER TABLE "sepay_payments" ADD CONSTRAINT "FK_050687bcbe6aae1dacc60b2cc23" FOREIGN KEY ("settlement_id") REFERENCES "settlements"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "sepay_payments" ADD CONSTRAINT "FK_9d1cd0ed315eb520db118dae237" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "sepay_payments" ADD CONSTRAINT "FK_2cbe5a685d41de30e27b2eb284e" FOREIGN KEY ("from_member_id") REFERENCES "trip_members"("id") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED`);
        await queryRunner.query(`ALTER TABLE "sepay_payments" ADD CONSTRAINT "FK_d3ab39637455f166b50afad5adb" FOREIGN KEY ("to_member_id") REFERENCES "trip_members"("id") ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "sepay_payments" DROP CONSTRAINT "FK_d3ab39637455f166b50afad5adb"`);
        await queryRunner.query(`ALTER TABLE "sepay_payments" DROP CONSTRAINT "FK_2cbe5a685d41de30e27b2eb284e"`);
        await queryRunner.query(`ALTER TABLE "sepay_payments" DROP CONSTRAINT "FK_9d1cd0ed315eb520db118dae237"`);
        await queryRunner.query(`ALTER TABLE "sepay_payments" DROP CONSTRAINT "FK_050687bcbe6aae1dacc60b2cc23"`);
        await queryRunner.query(`ALTER TABLE "settlements" DROP CONSTRAINT "UQ_bbdb8403967f1000eaf5e47fb4e"`);
        await queryRunner.query(`ALTER TABLE "settlements" DROP COLUMN "sepay_transaction_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_84ca4a9c83525db25de71b9b24"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_0deac9e4cd46b4ccabe8f6ede8"`);
        await queryRunner.query(`DROP TABLE "sepay_payments"`);
    }

}
