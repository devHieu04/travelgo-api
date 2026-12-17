import { MigrationInterface, QueryRunner } from "typeorm";

export class ConsentAndTripRequests1797521327188 implements MigrationInterface {
    name = 'ConsentAndTripRequests1797521327188'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "users" ADD "consent_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "users" ADD "consent_version" character varying(32)`);
        await queryRunner.query(`ALTER TABLE "trips" ADD "creation_key" character(64)`);
        await queryRunner.query(`ALTER TABLE "trips" ADD CONSTRAINT "UQ_ff3c71d2e76ac5858526b5d9b2a" UNIQUE ("creation_key")`);
        await queryRunner.query(`ALTER TABLE "trips" ADD "creation_hash" character(64)`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "trips" DROP COLUMN "creation_hash"`);
        await queryRunner.query(`ALTER TABLE "trips" DROP CONSTRAINT "UQ_ff3c71d2e76ac5858526b5d9b2a"`);
        await queryRunner.query(`ALTER TABLE "trips" DROP COLUMN "creation_key"`);
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "consent_version"`);
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "consent_at"`);
    }

}
