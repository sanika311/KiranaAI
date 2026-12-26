# KiranaAI – AI-Powered Digital Manager for Kirana Stores

KiranaAI is an AI-powered digital management system designed to help small kirana (grocery) shop owners manage their daily business operations efficiently.

It provides a centralized platform for managing products, sales, inventory, customers, suppliers, purchases, and business reports.

## Features

- **Dashboard:** View important business summaries.
- **Product Management:** Add, update, archive, and manage products.
- **Sales Management:** Record sales and track transactions.
- **Customer & Khata Management:** Manage customers and outstanding balances.
- **Inventory Management:** Monitor stock and inventory transactions.
- **Supplier Management:** Maintain supplier information.
- **Purchase Management:** Record purchases and pending payments.
- **Business Reports:** View sales and business summaries.
- **AI Assistant:** Get assistance using Google Gemini.
- **Dark & Light Mode:** Switch between application themes.

## Technology Stack

| Component | Technology |
|---|---|
| Frontend | Angular, TypeScript, SCSS |
| Backend | NestJS, Node.js |
| Database | PostgreSQL |
| ORM | Prisma |
| AI Integration | Google Gemini API |
| Version Control | Git & GitHub |

## Project Structure

```text
KiranaAI/
├── backend/
│   ├── prisma/
│   ├── src/
│   ├── test/
│   └── .env.example
│
├── frontend/
│   ├── public/
│   └── src/
│
├── .gitignore
└── README.md
```

## Getting Started

### Prerequisites

- Node.js and npm
- PostgreSQL
- Git
- Google Gemini API key (for AI Assistant functionality)

### 1. Clone the repository

```bash
git clone https://github.com/sanika311/KiranaAI.git
cd KiranaAI
```

### 2. Set up the backend

```bash
cd backend
npm install
```

Create a `.env` file using `.env.example` as a reference.

Configure your PostgreSQL connection and Gemini API key in the `.env` file.

Generate Prisma Client:

```bash
npm run prisma:generate
```

Apply database migrations:

```bash
npm run prisma:migrate
```

Start the backend:

```bash
npm run start:dev
```

Backend runs at `http://localhost:3000`.

### 3. Set up the frontend

Open a new terminal:

```bash
cd frontend
npm install
npm start
```

Frontend runs at `http://localhost:4200`.

## Security

- Actual environment files and API keys must never be committed.
- Use `.env` files for local configuration.
- Keep database credentials private.
- Authentication and multi-shop security are planned for future development.

## Future Improvements

- User authentication and authorization.
- Multi-shop support.
- Production deployment.
- Improved AI-powered business insights.
- Additional analytics and reporting.

## Project Status

KiranaAI is an actively developed academic and portfolio project built as part of a B.Tech Artificial Intelligence and Machine Learning journey.

## Author

**Sanika Kakade**

B.Tech – Artificial Intelligence and Machine Learning

GitHub: [sanika311](https://github.com/sanika311)

---

*Built with the goal of making digital business management simpler for local kirana stores.*
