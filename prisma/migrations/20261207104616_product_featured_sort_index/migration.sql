-- CreateIndex
CREATE INDEX `Product_status_deletedAt_isFeatured_createdAt_idx` ON `Product`(`status`, `deletedAt`, `isFeatured`, `createdAt`);
