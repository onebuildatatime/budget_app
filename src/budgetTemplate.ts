import {
  createId,
  inferRecurring,
  inferThemeId,
  type Category,
  type CategoryBucket,
} from '../budgetModel';
import { t } from './i18n';

export const bucketTargets: Record<CategoryBucket, number> = { needs: 0.5, wants: 0.3, savings: 0.2 };

type TemplateItem = { name: string; bucket: CategoryBucket; share: number; subcategories: string[] };

// 50/30/20 rule: shares add up to 1.
const items: TemplateItem[] = [
  { name: 'Housing', bucket: 'needs', share: 0.25, subcategories: ['Rent or mortgage', 'Home maintenance'] },
  { name: 'Groceries', bucket: 'needs', share: 0.1, subcategories: ['Supermarket', 'Household supplies'] },
  { name: 'Utilities', bucket: 'needs', share: 0.05, subcategories: ['Electricity', 'Water', 'Internet', 'Phone'] },
  { name: 'Transport', bucket: 'needs', share: 0.05, subcategories: ['Public transport', 'Fuel', 'Car costs'] },
  { name: 'Health & Insurance', bucket: 'needs', share: 0.05, subcategories: ['Insurance', 'Pharmacy', 'Doctor'] },
  { name: 'Eating Out', bucket: 'wants', share: 0.1, subcategories: ['Restaurants', 'Takeaway', 'Coffee'] },
  { name: 'Shopping', bucket: 'wants', share: 0.08, subcategories: ['Clothing', 'Personal care', 'Gifts'] },
  { name: 'Entertainment', bucket: 'wants', share: 0.07, subcategories: ['Subscriptions', 'Hobbies', 'Going out'] },
  { name: 'Travel', bucket: 'wants', share: 0.05, subcategories: ['Trips', 'Weekend getaways'] },
  { name: 'Emergency Fund', bucket: 'savings', share: 0.1, subcategories: [] },
  { name: 'Investments', bucket: 'savings', share: 0.07, subcategories: ['Retirement', 'Index funds'] },
  { name: 'Debt Payoff', bucket: 'savings', share: 0.03, subcategories: [] },
];

export function buildTemplateCategories(income: number): Category[] {
  // Names are translated when the budget is created; after that they're the user's own text.
  const categories = items.map((item, index) => ({
    id: createId('cat'),
    name: t(item.name),
    planned: Math.floor(income * item.share * 100) / 100,
    subcategories: item.subcategories.map((s) => t(s)),
    subcategoryBudgets: {},
    bucket: item.bucket,
    themeId: inferThemeId(item.name, index),
    recurring: inferRecurring(item.name),
  }));
  // Rounding leftovers go to the emergency fund so the total equals income exactly.
  const assigned = categories.reduce((sum, c) => sum + c.planned, 0);
  const emergency = categories[items.findIndex((item) => item.name === 'Emergency Fund')];
  emergency.planned = Math.round((emergency.planned + income - assigned) * 100) / 100;
  return categories;
}

type TripItem = { name: string; share: number; subcategories: string[] };

const gettingThere = (share: number): TripItem => ({ name: 'Getting there', share, subcategories: ['Flights', 'Trains', 'Airport transfers'] });
const stay = (share: number, subcategories = ['Hotels', 'Rentals']): TripItem => ({ name: 'Accommodation', share, subcategories });
const food = (share: number): TripItem => ({ name: 'Food & drink', share, subcategories: ['Restaurants', 'Groceries', 'Coffee & snacks'] });
const localTransport = (share: number): TripItem => ({ name: 'Local transport', share, subcategories: ['Public transport', 'Taxis'] });
const activities = (share: number): TripItem => ({ name: 'Activities', share, subcategories: ['Tours', 'Tickets', 'Experiences'] });
const shopping = (share: number): TripItem => ({ name: 'Shopping', share, subcategories: ['Souvenirs', 'Gifts'] });
// Rounding leftovers go to the buffer, which is always last.
const buffer = (share: number): TripItem => ({ name: 'Buffer', share, subcategories: [] });

export type TripTemplateId = 'city' | 'beach' | 'backpacking' | 'road' | 'ski' | 'event';

// Shares in each template add up to 1.
export const tripTemplates: {
  id: TripTemplateId;
  name: string;
  detail: string;
  icon: 'map-pin' | 'sun' | 'compass' | 'truck' | 'triangle' | 'gift';
  items: TripItem[];
}[] = [
  {
    id: 'city', name: 'City break', detail: 'Hotel, food and sights.', icon: 'map-pin',
    items: [gettingThere(0.25), stay(0.33), food(0.22), activities(0.1), localTransport(0.05), shopping(0.02), buffer(0.03)],
  },
  {
    id: 'beach', name: 'Beach holiday', detail: 'Flights and a place to relax.', icon: 'sun',
    items: [gettingThere(0.3), stay(0.33), food(0.22), activities(0.07), localTransport(0.03), shopping(0.02), buffer(0.03)],
  },
  {
    id: 'backpacking', name: 'Backpacking', detail: 'Cheap beds and lots of moving around.', icon: 'compass',
    items: [gettingThere(0.3), stay(0.2, ['Hostels', 'Rentals']), food(0.22), localTransport(0.13), activities(0.1), buffer(0.05)],
  },
  {
    id: 'road', name: 'Road trip', detail: 'A car, fuel and a new bed most nights.', icon: 'truck',
    items: [
      { name: 'Car hire', share: 0.2, subcategories: [] },
      { name: 'Fuel & tolls', share: 0.25, subcategories: ['Fuel', 'Tolls', 'Parking'] },
      stay(0.3), food(0.17), activities(0.05), buffer(0.03),
    ],
  },
  {
    id: 'ski', name: 'Ski trip', detail: 'Lift passes, gear and a chalet.', icon: 'triangle',
    items: [
      gettingThere(0.2), stay(0.35),
      { name: 'Lift passes', share: 0.2, subcategories: [] },
      { name: 'Equipment hire', share: 0.08, subcategories: ['Skis or snowboard', 'Lessons'] },
      food(0.14), buffer(0.03),
    ],
  },
  {
    id: 'event', name: 'Wedding or event', detail: 'Travel, an outfit and a gift.', icon: 'gift',
    items: [
      gettingThere(0.25), stay(0.3),
      { name: 'Gift', share: 0.15, subcategories: [] },
      { name: 'Outfit', share: 0.15, subcategories: ['Clothing', 'Hair & make-up'] },
      food(0.1), buffer(0.05),
    ],
  },
];

export function buildTripCategories(total: number, templateId: TripTemplateId = 'city'): Category[] {
  const template = tripTemplates.find((tpl) => tpl.id === templateId) ?? tripTemplates[0];
  const categories = template.items.map((item, index) => ({
    id: createId('cat'),
    name: t(item.name),
    planned: Math.floor(total * item.share * 100) / 100,
    subcategories: item.subcategories.map((s) => t(s)),
    subcategoryBudgets: {},
    bucket: 'wants' as CategoryBucket,
    themeId: inferThemeId(item.name, index),
    recurring: false,
  }));
  const assigned = categories.reduce((sum, c) => sum + c.planned, 0);
  const last = categories[categories.length - 1];
  last.planned = Math.round((last.planned + total - assigned) * 100) / 100;
  return categories;
}
