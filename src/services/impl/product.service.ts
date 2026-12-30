import {type Cradle} from '@fastify/awilix';
import {type INotificationService} from '../notifications.port.js';
import {type Product} from '@/db/schema.js';
import {type ProductRepository} from '@/repositories/product.repository.js';

const DAY_IN_MS = 24 * 60 * 60 * 1000;

export class ProductService {
	private readonly notificationService: INotificationService;
	private readonly productRepository: ProductRepository;

	public constructor({ns, productRepository}: Pick<Cradle, 'ns' | 'productRepository'>) {
		this.notificationService = ns;
		this.productRepository = productRepository;
	}

	public async processOrderedProduct(product: Product): Promise<void> {
		switch (product.type) {
			case 'NORMAL': {
				await this.processNormalProduct(product);
				break;
			}

			case 'SEASONAL': {
				await this.processSeasonalProduct(product);
				break;
			}

			case 'EXPIRABLE': {
				await this.processExpirableProduct(product);
				break;
			}

			default: {
				// Unknown types are ignored
				break;
			}
		}
	}

	private async processNormalProduct(product: Product): Promise<void> {
		if (product.available > 0) {
			await this.sellOneUnit(product);
		} else if (product.leadTime > 0) {
			this.notifyDelay(product);
		}
	}

	private async processSeasonalProduct(product: Product): Promise<void> {
		const now = new Date();
		const seasonStart = product.seasonStartDate!;
		const seasonEnd = product.seasonEndDate!;
		const isInSeason = seasonStart < now && now < seasonEnd;
		const restockDate = new Date(now.getTime() + (product.leadTime * DAY_IN_MS));

		if (isInSeason && product.available > 0) {
			await this.sellOneUnit(product);
		} else if (restockDate > seasonEnd) {
			this.notificationService.sendOutOfStockNotification(product.name);
			await this.clearStock(product);
		} else if (now < seasonStart) {
			// The stock is kept for the upcoming season
			this.notificationService.sendOutOfStockNotification(product.name);
		} else {
			this.notifyDelay(product);
		}
	}

	private async processExpirableProduct(product: Product): Promise<void> {
		const expiryDate = product.expiryDate!;
		const isExpired = expiryDate <= new Date();

		if (product.available > 0 && !isExpired) {
			await this.sellOneUnit(product);
		} else {
			this.notificationService.sendExpirationNotification(product.name, expiryDate);
			await this.clearStock(product);
		}
	}

	private async sellOneUnit(product: Product): Promise<void> {
		await this.productRepository.updateAvailable(product.id, product.available - 1);
	}

	private async clearStock(product: Product): Promise<void> {
		await this.productRepository.updateAvailable(product.id, 0);
	}

	private notifyDelay(product: Product): void {
		this.notificationService.sendDelayNotification(product.leadTime, product.name);
	}
}
