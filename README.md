# Cloud Cost Calculator

Compare monthly and annual cloud infrastructure costs across **IONOS Cloud**, **AWS**, **Google Cloud Platform**, and **Microsoft Azure** — all in one place.

---

## What It Does

The Cloud Cost Calculator lets you configure your infrastructure requirements and instantly see a side-by-side cost breakdown for all four providers. Costs are broken down into:

- **Compute** — virtual machine / server hourly rates
- **Storage** — SSD or HDD block storage per GB
- **Egress** — outbound data transfer charges (including free-tier thresholds)

A bar chart and savings banner make it easy to spot which provider saves you the most money for your specific workload.

Azure pricing is fetched live from the Azure Pricing API. IONOS, AWS, and GCP pricing reflects published rates as of March 2026.

---

## How to Use It

### 1. Choose Your Server Type (IONOS)

Select from three IONOS server types to find the closest match for your workload:

- **vCPU Servers** — flexible per-core/RAM pricing; choose your own storage
- **Basic Cubes** — fixed hourly bundles with built-in SSD storage
- **Memory Cubes** — high-RAM variants of the Cube lineup

### 2. Set Instance Size

Pick **Small**, **Medium**, **Large**, or **XLarge**. Each size maps to equivalent instance families on AWS (m6i), GCP (N2 standard), and Azure (Dsv5).

### 3. Configure Your Environment

| Setting | Options |
|---|---|
| Quantity | 1–100 servers (drag the slider) |
| Operating System | Linux or Windows |
| Commitment Term | On-Demand, 1-Year, or 3-Year reserved/CUD |
| Region | North America or Europe |
| Storage | SSD or HDD, 50 GB to 20 TB per server (vCPU only) |
| Monthly Egress | 0–50 TB outbound transfer per month |

### 4. Read the Results

- **Cost cards** show the monthly and annual total for each provider
- **The bar chart** breaks down Compute, Storage, and Egress costs visually
- **The savings banner** shows how much you could save by choosing IONOS over the most expensive alternative
- **Azure** shows a "Live" badge when pricing was fetched successfully, or a "Static" badge if it fell back to cached values

---

## Running Locally

```bash
npm install
npm start
```

The app will be available at `http://localhost:3000`.

For active development with hot reload:

```bash
npm run dev
```
