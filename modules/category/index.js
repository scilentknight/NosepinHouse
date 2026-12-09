import { prisma } from "@/lib/prisma";
import { invalidateAfter, onCategoriesChanged } from "@/lib/cache/invalidation";
import CategoryRepository from "./repositories/CategoryRepository";
import CategoryService from "./services/CategoryService";
import CategoryController from "./controllers/CategoryController";

export const categoryRepository = new CategoryRepository(prisma);
export const categoryService = new CategoryService(categoryRepository);
invalidateAfter(categoryService, ["createCategory", "updateCategory", "deleteCategory", "permanentDeleteCategory", "restoreCategory", "handleBulkAction", "reorderCategories"], onCategoriesChanged);
export const categoryController = new CategoryController(categoryService);

export { CategoryRepository, CategoryService, CategoryController };
