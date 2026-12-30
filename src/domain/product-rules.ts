import {type Product} from '@/db/schema.js';

const DAY_IN_MS = 24 * 60 * 60 * 1000;

export type ProductNotification =
	| {kind: 'DELAY'; leadTime: number}
	| {kind: 'OUT_OF_STOCK'}
	| {kind: 'EXPIRED'; expiryDate: Date};

export type Decision = {
	available: number;
	notification?: ProductNotification;
};

/** Decides what happens to an ordered product. Pure: no database, no notification, no clock. */
export function decide(product: Product, now: Date): Decision {
	switch (product.type) {
		case 'NORMAL': {
			return decideNormal(product);
		}

		case 'SEASONAL': {
			return decideSeasonal(product, now);
		}

		case 'EXPIRABLE': {
			return decideExpirable(product, now);
		}

		default: {
			// Unknown types are ignored
			return {available: product.available};
		}
	}
}

function decideNormal(product: Product): Decision {
	if (product.available > 0) {
		return sellOne(product);
	}

	if (product.leadTime > 0) {
		return announceDelay(product);
	}

	return {available: product.available};
}

function decideSeasonal(product: Product, now: Date): Decision {
	const seasonStart = product.seasonStartDate!;
	const seasonEnd = product.seasonEndDate!;
	const isInSeason = seasonStart < now && now < seasonEnd;
	const restockDate = new Date(now.getTime() + (product.leadTime * DAY_IN_MS));

	if (isInSeason && product.available > 0) {
		return sellOne(product);
	}

	if (restockDate > seasonEnd) {
		return {available: 0, notification: {kind: 'OUT_OF_STOCK'}};
	}

	if (now < seasonStart) {
		// The stock is kept for the upcoming season
		return {available: product.available, notification: {kind: 'OUT_OF_STOCK'}};
	}

	return announceDelay(product);
}

function decideExpirable(product: Product, now: Date): Decision {
	const expiryDate = product.expiryDate!;

	if (product.available > 0 && now < expiryDate) {
		return sellOne(product);
	}

	return {available: 0, notification: {kind: 'EXPIRED', expiryDate}};
}

function sellOne(product: Product): Decision {
	return {available: product.available - 1};
}

function announceDelay(product: Product): Decision {
	return {available: product.available, notification: {kind: 'DELAY', leadTime: product.leadTime}};
}
