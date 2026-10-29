-- Fuzzy name matching needs pg_trgm before the GIN indexes below.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "public"."Role" AS ENUM ('RB_OFFICER', 'PGRC_OFFICER', 'CELL_OFFICER', 'REGIONAL_OFFICER', 'SENIOR_MANAGEMENT', 'ADMIN');

-- CreateEnum
CREATE TYPE "public"."CaseStatus" AS ENUM ('RECEIVED', 'ASSIGNED', 'UNDER_PROCESS', 'AWAITING_REPLY', 'TRANSFERRED', 'DISPOSED', 'REOPENED');

-- CreateEnum
CREATE TYPE "public"."SuggestionType" AS ENUM ('DUPLICATE', 'OVERLAP', 'BRIDGE', 'FALSE_CLOSURE');

-- CreateEnum
CREATE TYPE "public"."SuggestionStatus" AS ENUM ('PENDING', 'LINKED', 'NOT_RELATED');

-- CreateEnum
CREATE TYPE "public"."GroupStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "public"."AckStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'OVERRIDDEN');

-- CreateEnum
CREATE TYPE "public"."AlertType" AS ENUM ('OVERLAP', 'DUPLICATE', 'PENDING', 'SLA_WARNING', 'SLA_BREACH', 'ESCALATION', 'ORPHAN', 'PING_PONG', 'FALSE_CLOSURE', 'BRIDGE', 'ACK_REQUEST');

-- CreateEnum
CREATE TYPE "public"."AlertLevel" AS ENUM ('INFO', 'WARNING', 'CRITICAL');

-- CreateEnum
CREATE TYPE "public"."AlertStatus" AS ENUM ('OPEN', 'RESOLVED');

-- CreateTable
CREATE TABLE "public"."bureaus" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bureaus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."regions" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "regions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."users" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "public"."Role" NOT NULL,
    "bureau_id" UUID,
    "region_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."trusts" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "trusts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."institutions" (
    "id" UUID NOT NULL,
    "permanent_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "normalized_name" TEXT NOT NULL,
    "address" TEXT,
    "district" TEXT,
    "state" TEXT,
    "pincode" TEXT,
    "region_id" UUID,
    "email_domain" TEXT,
    "phone" TEXT,
    "trust_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "institutions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."institution_aliases" (
    "id" UUID NOT NULL,
    "institution_id" UUID NOT NULL,
    "alias" TEXT NOT NULL,
    "normalized_alias" TEXT NOT NULL,
    "confirmed_by" UUID,
    "from_case_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "institution_aliases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."cases" (
    "id" UUID NOT NULL,
    "case_no" TEXT NOT NULL,
    "institution_id" UUID,
    "raw_institution_name" TEXT NOT NULL,
    "received_on" DATE NOT NULL,
    "source" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "bureau_id" UUID NOT NULL,
    "assigned_to" UUID,
    "status" "public"."CaseStatus" NOT NULL DEFAULT 'RECEIVED',
    "flags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "last_action_at" TIMESTAMPTZ(3),
    "last_action_text" TEXT,
    "expected_disposal_on" DATE,
    "sla_due_on" DATE,
    "disposed_on" DATE,
    "outcome" TEXT,
    "next_action" JSONB,
    "group_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."case_fingerprints" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "issue_type" TEXT NOT NULL,
    "year" INTEGER,
    "course" TEXT,
    "amount" INTEGER,
    "remedy" TEXT,
    "edited_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "case_fingerprints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."case_events" (
    "id" UUID NOT NULL,
    "seq" SERIAL NOT NULL,
    "case_id" UUID,
    "institution_id" UUID,
    "actor_id" UUID,
    "bureau_id" UUID,
    "type" TEXT NOT NULL,
    "from_status" "public"."CaseStatus",
    "to_status" "public"."CaseStatus",
    "remarks" TEXT,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "at" TIMESTAMPTZ(3) NOT NULL,
    "prev_hash" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "case_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."transfers" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "from_bureau_id" UUID NOT NULL,
    "to_bureau_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "sent_at" TIMESTAMPTZ(3) NOT NULL,
    "accepted_at" TIMESTAMPTZ(3),
    "accepted_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."documents" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "file_key" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "uploaded_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."suggestions" (
    "id" UUID NOT NULL,
    "type" "public"."SuggestionType" NOT NULL,
    "case_a_id" UUID NOT NULL,
    "case_b_id" UUID,
    "institution_id" UUID,
    "confidence" INTEGER NOT NULL,
    "reasons" JSONB NOT NULL,
    "status" "public"."SuggestionStatus" NOT NULL DEFAULT 'PENDING',
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "suggestions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."case_groups" (
    "id" UUID NOT NULL,
    "institution_id" UUID NOT NULL,
    "lead_bureau_id" UUID,
    "lead_confirmed_by" UUID,
    "status" "public"."GroupStatus" NOT NULL DEFAULT 'OPEN',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "case_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ack_requests" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "requested_by" UUID NOT NULL,
    "status" "public"."AckStatus" NOT NULL DEFAULT 'PENDING',
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ack_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."coordination_notes" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "from_bureau_id" UUID NOT NULL,
    "to_bureau_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "sent_by" UUID NOT NULL,
    "sent_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "coordination_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."alerts" (
    "id" UUID NOT NULL,
    "type" "public"."AlertType" NOT NULL,
    "level" "public"."AlertLevel" NOT NULL,
    "dedupe_key" TEXT NOT NULL,
    "case_id" UUID,
    "group_id" UUID,
    "bureau_id" UUID,
    "user_id" UUID,
    "message" TEXT NOT NULL,
    "status" "public"."AlertStatus" NOT NULL DEFAULT 'OPEN',
    "resolved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."sla_rules" (
    "id" UUID NOT NULL,
    "bureau_id" UUID NOT NULL,
    "category" TEXT,
    "due_days" INTEGER NOT NULL,
    "warn_before_days" INTEGER NOT NULL,
    "escalation" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sla_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."settings" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bureaus_code_key" ON "public"."bureaus"("code");

-- CreateIndex
CREATE UNIQUE INDEX "regions_code_key" ON "public"."regions"("code");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "public"."users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "institutions_permanent_id_key" ON "public"."institutions"("permanent_id");

-- CreateIndex
CREATE INDEX "institutions_normalized_name_trgm" ON "public"."institutions" USING GIN ("normalized_name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "institution_aliases_normalized_alias_trgm" ON "public"."institution_aliases" USING GIN ("normalized_alias" gin_trgm_ops);

-- CreateIndex
CREATE UNIQUE INDEX "institution_aliases_institution_id_normalized_alias_key" ON "public"."institution_aliases"("institution_id", "normalized_alias");

-- CreateIndex
CREATE UNIQUE INDEX "cases_case_no_key" ON "public"."cases"("case_no");

-- CreateIndex
CREATE INDEX "cases_institution_id_status_idx" ON "public"."cases"("institution_id", "status");

-- CreateIndex
CREATE INDEX "cases_bureau_id_status_idx" ON "public"."cases"("bureau_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "case_fingerprints_case_id_key" ON "public"."case_fingerprints"("case_id");

-- CreateIndex
CREATE UNIQUE INDEX "case_events_seq_key" ON "public"."case_events"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "case_events_hash_key" ON "public"."case_events"("hash");

-- CreateIndex
CREATE INDEX "case_events_institution_id_at_idx" ON "public"."case_events"("institution_id", "at");

-- CreateIndex
CREATE INDEX "case_events_case_id_seq_idx" ON "public"."case_events"("case_id", "seq");

-- CreateIndex
CREATE INDEX "transfers_case_id_sent_at_idx" ON "public"."transfers"("case_id", "sent_at");

-- CreateIndex
CREATE INDEX "suggestions_status_type_idx" ON "public"."suggestions"("status", "type");

-- CreateIndex
CREATE INDEX "suggestions_case_a_id_case_b_id_idx" ON "public"."suggestions"("case_a_id", "case_b_id");

-- CreateIndex
CREATE INDEX "ack_requests_group_id_status_idx" ON "public"."ack_requests"("group_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "alerts_dedupe_key_key" ON "public"."alerts"("dedupe_key");

-- CreateIndex
CREATE INDEX "alerts_status_bureau_id_idx" ON "public"."alerts"("status", "bureau_id");

-- CreateIndex
CREATE INDEX "alerts_status_user_id_idx" ON "public"."alerts"("status", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "sla_rules_bureau_id_category_key" ON "public"."sla_rules"("bureau_id", "category");

-- CreateIndex
CREATE UNIQUE INDEX "settings_key_key" ON "public"."settings"("key");

-- AddForeignKey
ALTER TABLE "public"."users" ADD CONSTRAINT "users_bureau_id_fkey" FOREIGN KEY ("bureau_id") REFERENCES "public"."bureaus"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."users" ADD CONSTRAINT "users_region_id_fkey" FOREIGN KEY ("region_id") REFERENCES "public"."regions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."institutions" ADD CONSTRAINT "institutions_region_id_fkey" FOREIGN KEY ("region_id") REFERENCES "public"."regions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."institutions" ADD CONSTRAINT "institutions_trust_id_fkey" FOREIGN KEY ("trust_id") REFERENCES "public"."trusts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."institution_aliases" ADD CONSTRAINT "institution_aliases_institution_id_fkey" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."institution_aliases" ADD CONSTRAINT "institution_aliases_confirmed_by_fkey" FOREIGN KEY ("confirmed_by") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."institution_aliases" ADD CONSTRAINT "institution_aliases_from_case_id_fkey" FOREIGN KEY ("from_case_id") REFERENCES "public"."cases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."cases" ADD CONSTRAINT "cases_institution_id_fkey" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."cases" ADD CONSTRAINT "cases_bureau_id_fkey" FOREIGN KEY ("bureau_id") REFERENCES "public"."bureaus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."cases" ADD CONSTRAINT "cases_assigned_to_fkey" FOREIGN KEY ("assigned_to") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."cases" ADD CONSTRAINT "cases_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."case_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."case_fingerprints" ADD CONSTRAINT "case_fingerprints_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."case_fingerprints" ADD CONSTRAINT "case_fingerprints_edited_by_fkey" FOREIGN KEY ("edited_by") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."case_events" ADD CONSTRAINT "case_events_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."case_events" ADD CONSTRAINT "case_events_institution_id_fkey" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."case_events" ADD CONSTRAINT "case_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."case_events" ADD CONSTRAINT "case_events_bureau_id_fkey" FOREIGN KEY ("bureau_id") REFERENCES "public"."bureaus"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."transfers" ADD CONSTRAINT "transfers_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."transfers" ADD CONSTRAINT "transfers_from_bureau_id_fkey" FOREIGN KEY ("from_bureau_id") REFERENCES "public"."bureaus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."transfers" ADD CONSTRAINT "transfers_to_bureau_id_fkey" FOREIGN KEY ("to_bureau_id") REFERENCES "public"."bureaus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."transfers" ADD CONSTRAINT "transfers_accepted_by_fkey" FOREIGN KEY ("accepted_by") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."documents" ADD CONSTRAINT "documents_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."documents" ADD CONSTRAINT "documents_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."suggestions" ADD CONSTRAINT "suggestions_case_a_id_fkey" FOREIGN KEY ("case_a_id") REFERENCES "public"."cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."suggestions" ADD CONSTRAINT "suggestions_case_b_id_fkey" FOREIGN KEY ("case_b_id") REFERENCES "public"."cases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."suggestions" ADD CONSTRAINT "suggestions_institution_id_fkey" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."suggestions" ADD CONSTRAINT "suggestions_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."case_groups" ADD CONSTRAINT "case_groups_institution_id_fkey" FOREIGN KEY ("institution_id") REFERENCES "public"."institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."case_groups" ADD CONSTRAINT "case_groups_lead_bureau_id_fkey" FOREIGN KEY ("lead_bureau_id") REFERENCES "public"."bureaus"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."case_groups" ADD CONSTRAINT "case_groups_lead_confirmed_by_fkey" FOREIGN KEY ("lead_confirmed_by") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ack_requests" ADD CONSTRAINT "ack_requests_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."case_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ack_requests" ADD CONSTRAINT "ack_requests_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ack_requests" ADD CONSTRAINT "ack_requests_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ack_requests" ADD CONSTRAINT "ack_requests_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."coordination_notes" ADD CONSTRAINT "coordination_notes_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."case_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."coordination_notes" ADD CONSTRAINT "coordination_notes_from_bureau_id_fkey" FOREIGN KEY ("from_bureau_id") REFERENCES "public"."bureaus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."coordination_notes" ADD CONSTRAINT "coordination_notes_to_bureau_id_fkey" FOREIGN KEY ("to_bureau_id") REFERENCES "public"."bureaus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."coordination_notes" ADD CONSTRAINT "coordination_notes_sent_by_fkey" FOREIGN KEY ("sent_by") REFERENCES "public"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."alerts" ADD CONSTRAINT "alerts_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."alerts" ADD CONSTRAINT "alerts_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."case_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."alerts" ADD CONSTRAINT "alerts_bureau_id_fkey" FOREIGN KEY ("bureau_id") REFERENCES "public"."bureaus"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."alerts" ADD CONSTRAINT "alerts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."sla_rules" ADD CONSTRAINT "sla_rules_bureau_id_fkey" FOREIGN KEY ("bureau_id") REFERENCES "public"."bureaus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

