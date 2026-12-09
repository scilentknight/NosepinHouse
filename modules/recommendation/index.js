import { config } from "@/lib/config/env";
import { buildRecommendationConfig, RecommendationCache } from "@/lib/recommendation";
import RecommendationRepository from "./repositories/RecommendationRepository.js";
import RecommendationService from "./services/RecommendationService.js";
import RecommendationController from "./controllers/RecommendationController.js";

const recommendationConfig = buildRecommendationConfig({
  alpha: config.recommendation.alpha,
  interactionWeights: config.recommendation.weights,
  similarityTopK: config.recommendation.similarityTopK,
  cacheTtlSeconds: config.recommendation.cacheTtlSeconds,
  halfLifeDays: config.recommendation.interactionHalfLifeDays,
});

// One instance per server process (globalThis survives dev hot-reloads and separate route bundles).
const globalKey = Symbol.for("nosepinhouse.recommendationService");
const recommendationService =
  globalThis[globalKey] ??
  (globalThis[globalKey] = new RecommendationService({
    repository: new RecommendationRepository(),
    config: recommendationConfig,
    cache: new RecommendationCache({ ttlSeconds: recommendationConfig.cacheTtlSeconds, maxEntries: 8 }),
  }));

const recommendationController = new RecommendationController(recommendationService);

/** Server-side event recording for cart / wishlist / checkout / review services (never throws). */
const interactionTrackingService = {
  trackEvent(event) {
    return recommendationService.trackEvent(event, { trusted: true });
  },
};

export { recommendationConfig, recommendationService, recommendationController, interactionTrackingService };
