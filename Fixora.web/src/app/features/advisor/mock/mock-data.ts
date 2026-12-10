/**
 * ILLUSTRATIVE DEMONSTRATION DATA ONLY. These constants are isolated from
 * every real service, store and API. Nothing here is read from or written to
 * the backend, and none of it represents a real customer, invoice or plan.
 */
export const MOCK_LABEL = 'Mock / Demonstration only';

export interface MockInstalment {
  readonly label: string;
  readonly amount: number;
  readonly dueInDays: number;
}

export interface MockFinanceScenario {
  readonly invoiceLabel: string;
  readonly total: number;
  readonly instalments: readonly MockInstalment[];
}

export const MOCK_FINANCE_SCENARIO: MockFinanceScenario = {
  invoiceLabel: 'Sample invoice (illustrative)',
  total: 30000,
  instalments: [
    { label: 'Instalment 1', amount: 10000, dueInDays: 30 },
    { label: 'Instalment 2', amount: 10000, dueInDays: 60 },
    { label: 'Instalment 3', amount: 10000, dueInDays: 90 },
  ],
};

export interface MockServicePlan {
  readonly name: string;
  readonly visitsPerYear: number;
  readonly illustrativePrice: number;
  readonly includes: readonly string[];
}

export const MOCK_SERVICE_PLANS: readonly MockServicePlan[] = [
  { name: 'Basic plan (sample)', visitsPerYear: 2, illustrativePrice: 12000, includes: ['Oil change', 'Safety check'] },
  { name: 'Plus plan (sample)', visitsPerYear: 4, illustrativePrice: 22000, includes: ['Oil change', 'Safety check', 'Brake inspection'] },
];
