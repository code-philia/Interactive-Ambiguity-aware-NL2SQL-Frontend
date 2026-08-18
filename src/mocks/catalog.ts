import type { DatabaseOption } from '../services/nl2sql/types'

export const databaseCatalog: DatabaseOption[] = [
  {
    id: 'transplant_allocation',
    name: 'Transplant Allocation',
    dialects: ['PostgreSQL'],
    source: 'preconfigured',
    status: 'ready',
    schema: [],
  },
  {
    id: 'sports_events_large',
    name: 'Sports Events Large',
    dialects: ['PostgreSQL'],
    source: 'preconfigured',
    status: 'ready',
    schema: [],
  },
  {
    id: 'commerce',
    name: 'Commerce Analytics',
    dialects: ['PostgreSQL', 'SQLite'],
    source: 'preconfigured',
    status: 'ready',
    schema: [
      {
        table: 'orders',
        columns: [
          { name: 'order_id', dataType: 'uuid', description: 'Unique order id' },
          { name: 'region', dataType: 'text', description: 'Sales region' },
          { name: 'gross_revenue', dataType: 'numeric', description: 'Revenue before discounts' },
          { name: 'net_revenue', dataType: 'numeric', description: 'Revenue after discounts' },
          { name: 'created_at', dataType: 'timestamp', description: 'Order timestamp' },
        ],
      },
      {
        table: 'customers',
        columns: [
          { name: 'customer_id', dataType: 'uuid', description: 'Unique customer id' },
          { name: 'segment', dataType: 'text', description: 'Business segment' },
        ],
      },
    ],
  },
  {
    id: 'support',
    name: 'Support Tickets',
    dialects: ['PostgreSQL'],
    source: 'preconfigured',
    status: 'ready',
    schema: [
      {
        table: 'tickets',
        columns: [
          { name: 'ticket_id', dataType: 'uuid', description: 'Unique ticket id' },
          { name: 'priority', dataType: 'text', description: 'Ticket priority' },
          { name: 'resolved_at', dataType: 'timestamp', description: 'Resolution timestamp' },
        ],
      },
    ],
  },
]
