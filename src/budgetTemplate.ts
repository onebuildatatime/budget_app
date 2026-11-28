import {
  createId,
  inferThemeId,
  type Category,
  type CategoryBucket,
} from '../budgetModel';
import { t } from './i18n';

export const bucketTargets: Record<CategoryBucket, number> = { needs: 0.5, wants: 0.3, savings: 0.2 };

type TemplateItem = { name: string; bucket: CategoryBucket; share: number; subcategories: string[]; bill?: boolean };

const need = (name: string, share: number, subcategories: string[] = [], bill = false): TemplateItem => ({ name, bucket: 'needs', share, subcategories, bill });
const want = (name: string, share: number, subcategories: string[] = []): TemplateItem => ({ name, bucket: 'wants', share, subcategories });
const save = (name: string, share: number, subcategories: string[] = []): TemplateItem => ({ name, bucket: 'savings', share, subcategories });

const housing = (share: number) => need('Housing', share, ['Rent or mortgage', 'Home maintenance'], true);
const groceries = (share: number) => need('Groceries', share, ['Supermarket', 'Household supplies']);
const utilities = (share: number) => need('Utilities', share, ['Electricity', 'Water', 'Internet', 'Phone'], true);
const transport = (share: number) => need('Transport', share, ['Public transport', 'Fuel', 'Car costs']);
const health = (share: number) => need('Health & Insurance', share, ['Insurance', 'Pharmacy', 'Doctor'], true);
const eatingOut = (share: number) => want('Eating Out', share, ['Restaurants', 'Takeaway', 'Coffee']);
const shopping = (share: number) => want('Shopping', share, ['Clothing', 'Personal care', 'Gifts']);
const entertainment = (share: number) => want('Entertainment', share, ['Subscriptions', 'Hobbies', 'Going out']);
const travel = (share: number) => want('Travel', share, ['Trips', 'Weekend getaways']);
const emergency = (share: number) => save('Emergency Fund', share);
const investments = (share: number) => save('Investments', share, ['Retirement', 'Index funds']);

export type MonthlyTemplateId = 'balanced' | 'student' | 'family' | 'saver' | 'debt' | 'irregular';

// Shares in each template add up to 1. Items marked as bills start as fixed costs.
export const monthlyTemplates: {
  id: MonthlyTemplateId;
  name: string;
  detail: string;
  icon: 'pie-chart' | 'book-open' | 'users' | 'trending-up' | 'credit-card' | 'activity';
  /** One short line on the card. */
  fact: string;
  /** Who the template suits. */
  goodFor: string;
  items: TemplateItem[];
}[] = [
  {
    id: 'balanced', name: '50/30/20 rule', detail: 'Half on needs, the rest on fun and saving.', icon: 'pie-chart',
    fact: 'Saves 20%', goodFor: 'Good when your income is steady and you want a simple, balanced plan.',
    items: [
      housing(0.25), groceries(0.1), utilities(0.05), transport(0.05), health(0.05),
      eatingOut(0.1), shopping(0.08), entertainment(0.07), travel(0.05),
      emergency(0.1), investments(0.07), save('Debt Payoff', 0.03),
    ],
  },
  {
    id: 'student', name: 'Student', detail: 'Rent first, then food and going out.', icon: 'book-open',
    fact: 'Saves 5%', goodFor: 'Good on a small or loan-based income, where rent takes most of it.',
    items: [
      need('Rent', 0.4, [], true), groceries(0.15), need('Transport', 0.08, ['Public transport']),
      need('Phone & internet', 0.05, ['Phone', 'Internet'], true), need('Study costs', 0.07, ['Books', 'Course fees']),
      eatingOut(0.1), want('Going out', 0.1), emergency(0.05),
    ],
  },
  {
    id: 'family', name: 'Family', detail: 'Childcare, groceries and the kids.', icon: 'users',
    fact: 'Saves 15%', goodFor: 'Good for a household with children, with money set aside for them.',
    items: [
      housing(0.3), groceries(0.15), need('Childcare', 0.1, ['Nursery', 'Babysitting'], true), utilities(0.06), transport(0.07), health(0.06),
      want("Kids' activities", 0.04, ['Sports', 'Lessons', 'School trips']), eatingOut(0.04), entertainment(0.03),
      emergency(0.08), save('Saving for the kids', 0.07),
    ],
  },
  {
    id: 'saver', name: 'Saving hard', detail: 'For a home, a goal or retiring early.', icon: 'trending-up',
    fact: 'Saves 35%', goodFor: 'Good when you have a goal in sight and can spend less on extras for a while.',
    items: [
      housing(0.25), groceries(0.09), utilities(0.05), transport(0.05), health(0.04),
      eatingOut(0.04), entertainment(0.04), shopping(0.04), travel(0.05),
      emergency(0.15), investments(0.2),
    ],
  },
  {
    id: 'debt', name: 'Paying off debt', detail: 'Clear what you owe, faster.', icon: 'credit-card',
    fact: '30% to debt', goodFor: "Good when you want to clear cards or loans quickly, with a safety net so you don't borrow again.",
    items: [
      housing(0.28), groceries(0.1), utilities(0.05), transport(0.05), health(0.04),
      eatingOut(0.04), entertainment(0.04),
      save('Debt Payoff', 0.3, ['Credit cards', 'Loans']), emergency(0.1),
    ],
  },
  {
    id: 'irregular', name: 'Irregular income', detail: 'Freelance or shifts: tax and a buffer first.', icon: 'activity',
    fact: '20% kept for tax', goodFor: 'Good when pay changes month to month: tax and a buffer for slow months come first.',
    items: [
      housing(0.25), groceries(0.1), utilities(0.05), transport(0.05), health(0.05), need('Tax', 0.2, [], true),
      eatingOut(0.06), entertainment(0.06),
      save('Slow-month buffer', 0.13), investments(0.05),
    ],
  },
];

/** How a template splits income between needs, wants and savings. */
export const bucketShares = (items: { bucket: CategoryBucket; share: number }[]) =>
  items.reduce((acc, item) => ({ ...acc, [item.bucket]: acc[item.bucket] + item.share }), { needs: 0, wants: 0, savings: 0 } as Record<CategoryBucket, number>);

export function buildTemplateCategories(income: number, templateId: MonthlyTemplateId = 'balanced'): Category[] {
  const template = monthlyTemplates.find((tpl) => tpl.id === templateId) ?? monthlyTemplates[0];
  // Names are translated when the budget is created; after that they're the user's own text.
  const categories = template.items.map((item, index) => ({
    id: createId('cat'),
    name: t(item.name),
    planned: Math.floor(income * item.share * 100) / 100,
    subcategories: item.subcategories.map((s) => t(s)),
    subcategoryBudgets: {},
    bucket: item.bucket,
    themeId: inferThemeId(item.name, index),
    recurring: !!item.bill,
  }));
  // Rounding leftovers go to the first savings category so the total equals income exactly.
  const assigned = categories.reduce((sum, c) => sum + c.planned, 0);
  const rest = categories[template.items.findIndex((item) => item.bucket === 'savings')];
  rest.planned = Math.round((rest.planned + income - assigned) * 100) / 100;
  return categories;
}

type TripItem = { name: string; share: number; subcategories: string[] };

const gettingThere = (share: number): TripItem => ({ name: 'Getting there', share, subcategories: ['Flights', 'Trains', 'Airport transfers'] });
const stay = (share: number, subcategories = ['Hotels', 'Rentals']): TripItem => ({ name: 'Accommodation', share, subcategories });
const food = (share: number): TripItem => ({ name: 'Food & drink', share, subcategories: ['Restaurants', 'Groceries', 'Coffee & snacks'] });
const localTransport = (share: number): TripItem => ({ name: 'Local transport', share, subcategories: ['Public transport', 'Taxis'] });
const activities = (share: number): TripItem => ({ name: 'Activities', share, subcategories: ['Tours', 'Tickets', 'Experiences'] });
const souvenirs = (share: number): TripItem => ({ name: 'Shopping', share, subcategories: ['Souvenirs', 'Gifts'] });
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
    items: [gettingThere(0.25), stay(0.33), food(0.22), activities(0.1), localTransport(0.05), souvenirs(0.02), buffer(0.03)],
  },
  {
    id: 'beach', name: 'Beach holiday', detail: 'Flights and a place to relax.', icon: 'sun',
    items: [gettingThere(0.3), stay(0.33), food(0.22), activities(0.07), localTransport(0.03), souvenirs(0.02), buffer(0.03)],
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
