# Architecture

```mermaid
flowchart LR
 Web[React web app] --> Chat[Genie agent]
 Chat --> Client[MCP SDK client]
 Client --> Tools[MCP tools]
 External[External AI client] --> HTTP[Authenticated /mcp]
 HTTP --> Tools
 Web --> REST[REST API]
 REST --> Commerce[Commerce services]
 Tools --> Commerce
 Commerce --> DB[(PostgreSQL)]
```

The internal agent uses the same tool registrations through an in-memory MCP transport. External clients use stateless Streamable HTTP. All commerce mutations share the same services.

## Data model

```mermaid
erDiagram
 User ||--|| Profile : has
 User ||--|| Cart : owns
 User ||--o{ Order : owns
 User ||--o{ OrderConfirmation : owns
 User ||--o{ Conversation : owns
 Restaurant ||--o{ Dish : serves
 Cart ||--o{ CartItem : contains
 Dish ||--o{ CartItem : references
 Order ||--|{ OrderItem : snapshots
 Order ||--|{ OrderStatusHistory : records
 Conversation ||--o{ Message : contains
 Message ||--o{ ToolExecution : records
```

Order items retain name and price snapshots. Monetary amounts in dish, cart and order responses are integer paise. Profile budgets and search price filters are rupees.

## Agent sequence

```mermaid
sequenceDiagram
 User->>Web: Send message
 Web->>Agent: Authenticated chat request
 Agent->>Groq: Conversation and tool schemas
 Groq-->>Agent: Tool call
 Agent->>MCP: Execute registered tool
 MCP->>Commerce: Validate and query
 Commerce->>DB: Read or write
 MCP-->>Agent: Structured result
 Agent-->>Web: Tool event
 Agent->>Groq: Tool result
 Groq-->>Web: Streamed response via agent
```

## Confirmation sequence

```mermaid
sequenceDiagram
 User->>API: Preview cart
 API->>DB: Store expiring fingerprint
 API-->>User: Summary and confirmation ID
 User->>API: Approve high value if required
 User->>API: Place with confirmation ID
 API->>DB: Lock user and validate fingerprint
 API->>DB: Create order and consume confirmation atomically
 API-->>User: Order
```

## Lifecycle

```mermaid
stateDiagram-v2
 PLACED --> ACCEPTED
 ACCEPTED --> PREPARING
 PREPARING --> OUT_FOR_DELIVERY
 OUT_FOR_DELIVERY --> DELIVERED
 PLACED --> CANCELLED
 ACCEPTED --> CANCELLED
```

The simulator compares elapsed time to the configured interval and resumes from persisted state. Conditional updates and unique history entries prevent duplicate transitions.

## Authentication and safety

Registration hashes passwords with bcrypt. Login issues a signed, expiring JWT. Middleware verifies issuer, algorithm and user token version, then derives identity from the token. Logout increments the version. Mutations lock the user row inside a transaction, including profile updates and order placement.

Diet and allergen checks run in commerce services. Cart totals include a flat ₹29 delivery fee. A missing user location uses preparation time plus 20 minutes. With coordinates, travel time uses Haversine distance at 20 km/h rounded up. No coordinates are inferred from an address.

The supplied is_open flag controls availability. Opening hours are displayed as source data and are not interpreted as a live schedule. Dataset prices are in rupees and converted to paise on import. Price bands are shown without inventing a per-person price.

## Tradeoffs

A single service keeps the hackathon deployment simple. Search filters matching dishes in application code after indexed city and cuisine selection. For larger catalogs, move filtering and pagination into indexed database queries. For multiple replicas, add a shared rate-limit store and a dedicated durable simulator worker. Row locks already protect order creation and status transitions.
