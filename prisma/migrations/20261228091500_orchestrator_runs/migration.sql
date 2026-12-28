-- CreateTable
CREATE TABLE "orchestrator_runs" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "request" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'planning',
    "plan" JSONB,
    "response" TEXT,
    "error_message" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "orchestrator_runs_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN "orchestrator_run_id" UUID;

-- CreateIndex
CREATE INDEX "orchestrator_runs_user_id_created_at_idx" ON "orchestrator_runs"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "orchestrator_runs_status_idx" ON "orchestrator_runs"("status");

-- CreateIndex
CREATE INDEX "tasks_orchestrator_run_id_idx" ON "tasks"("orchestrator_run_id");

-- AddForeignKey
ALTER TABLE "orchestrator_runs" ADD CONSTRAINT "orchestrator_runs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_orchestrator_run_id_fkey" FOREIGN KEY ("orchestrator_run_id") REFERENCES "orchestrator_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
