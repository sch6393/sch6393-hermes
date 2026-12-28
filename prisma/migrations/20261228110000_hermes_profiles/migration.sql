-- CreateTable
CREATE TABLE "hermes_profiles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "profile_name" TEXT NOT NULL,
    "api_server_key_encrypted" TEXT NOT NULL,
    "synced_at" TIMESTAMP(3),
    "sync_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hermes_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "hermes_profiles_user_id_key" ON "hermes_profiles"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "hermes_profiles_profile_name_key" ON "hermes_profiles"("profile_name");

-- AddForeignKey
ALTER TABLE "hermes_profiles" ADD CONSTRAINT "hermes_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
