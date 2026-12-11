---
title: Use Cases
description: "How journalists, researchers, policy analysts, advocates and AI agent builders use the US Government Public Data MCP server: campaign finance, the economy, health, environment, housing, education and more."
---

<script setup>
import UseCaseGrid from "@/components/UseCaseGrid.vue";

const SLUGS = {
  BEA: "bea",
  BLS: "bls",
  BTS: "bts",
  CDC: "cdc",
  Census: "census",
  CFPB: "cfpb",
  "ClinicalTrials.gov": "clinical-trials",
  CMS: "cms",
  "College Scorecard": "college-scorecard",
  Congress: "congress",
  DOL: "dol",
  EIA: "eia",
  EPA: "epa",
  FBI: "fbi",
  FDA: "fda",
  FDIC: "fdic",
  FEC: "fec",
  "Federal Register": "federal-register",
  FEMA: "fema",
  FRED: "fred",
  GovInfo: "govinfo",
  "GSA CALC": "gsa-calc",
  HUD: "hud",
  NAEP: "naep",
  NHTSA: "nhtsa",
  NIH: "nih",
  NOAA: "noaa",
  NREL: "nrel",
  NWS: "nws",
  "Open Payments": "open-payments",
  "Regulations.gov": "regulations",
  SEC: "sec",
  "Senate Lobbying": "senate-lobbying",
  Treasury: "treasury",
  USAspending: "usaspending",
  "USDA FoodData": "usda-fooddata",
  "USDA NASS": "usda-nass",
  USGS: "usgs",
  USPTO: "uspto",
  "World Bank": "world-bank",
};
const uses = (...names) => names.map(name => ({ name, link: `/sources/${SLUGS[name]}` }));

const politics = [
  {
    who: "Investigative journalists",
    prompt: "Which PACs gave to members of the Senate Banking Committee, and how did those members vote on bank deregulation?",
    sources: uses("FEC", "Senate Lobbying", "Congress"),
  },
  {
    who: "Campaign finance reporters",
    prompt: "Who are the biggest outside spenders for and against the candidates in this cycle's Senate races?",
    sources: uses("FEC"),
  },
  {
    who: "Government watchdogs",
    prompt: "Which contractors received the most Defense Department money last year, and what did they report spending on lobbying?",
    sources: uses("USAspending", "Senate Lobbying"),
  },
  {
    who: "Legislative staff",
    prompt: "Where do the drug pricing bills in this Congress stand, who cosponsors them, and is there a CBO report?",
    sources: uses("Congress", "GovInfo"),
  },
  {
    who: "Regulatory affairs teams",
    prompt: "Which proposed EPA rules are open for comment this month, and which dockets are drawing the most comments?",
    sources: uses("Federal Register", "Regulations.gov"),
  },
];

const economy = [
  {
    who: "Economists",
    prompt: "Plot CPI shelter inflation against the federal funds rate since 2015.",
    sources: uses("BLS", "FRED"),
  },
  {
    who: "Equity analysts",
    prompt: "Compare revenue and R&D spending across the five largest semiconductor companies, from their filings.",
    sources: uses("SEC"),
  },
  {
    who: "Banking analysts",
    prompt: "Which banks failed in the last five years, and how large were their deposits?",
    sources: uses("FDIC"),
  },
  {
    who: "Regional planners",
    prompt: "How do GDP and personal income growth compare across the Mountain West states?",
    sources: uses("BEA", "Census"),
  },
  {
    who: "Budget analysts",
    prompt: "How much interest has the federal government paid on its debt each month this year?",
    sources: uses("Treasury"),
  },
  {
    who: "Trade and logistics teams",
    prompt: "How have truck crossings at the U.S.-Mexico border changed since 2019?",
    sources: uses("BTS"),
  },
  {
    who: "Development economists",
    prompt: "Compare GDP per capita and life expectancy for the U.S., Canada and Mexico over 20 years.",
    sources: uses("World Bank"),
  },
];

const health = [
  {
    who: "Policy analysts",
    prompt: "How has federal healthcare spending changed in five years, and what happened to life expectancy?",
    sources: uses("USAspending", "Treasury", "CMS", "CDC"),
  },
  {
    who: "Drug safety researchers",
    prompt: "What are the most reported adverse reactions for semaglutide, and which trials are still recruiting?",
    sources: uses("FDA", "ClinicalTrials.gov"),
  },
  {
    who: "Health reporters",
    prompt: "Which companies paid cardiologists the most last year, and for what?",
    sources: uses("Open Payments"),
  },
  {
    who: "Public health teams",
    prompt: "Which counties in Ohio have the highest rates of obesity and diabetes?",
    sources: uses("CDC"),
  },
  {
    who: "Grant seekers",
    prompt: "Which institutions received the most NIH funding for Alzheimer's research?",
    sources: uses("NIH"),
  },
  {
    who: "Nutrition app builders",
    prompt: "Compare the protein, sugar and sodium in common breakfast cereals.",
    sources: uses("USDA FoodData"),
  },
];

const environment = [
  {
    who: "Environmental reporters",
    prompt: "Which facilities near Houston released the most toxic chemicals, and have they faced enforcement?",
    sources: uses("EPA"),
  },
  {
    who: "Energy analysts",
    prompt: "How have residential electricity prices changed by state since 2020?",
    sources: uses("EIA"),
  },
  {
    who: "Solar installers",
    prompt: "What is the solar potential at this address, and what does the local utility charge?",
    sources: uses("NREL"),
  },
  {
    who: "Emergency managers",
    prompt: "What weather alerts are active in Florida, and which counties had disaster declarations this year?",
    sources: uses("NWS", "FEMA"),
  },
  {
    who: "Earth scientists",
    prompt: "List this year's magnitude 5+ earthquakes near California and the current streamflow on the Colorado River.",
    sources: uses("USGS"),
  },
  {
    who: "Climate researchers",
    prompt: "How has average summer temperature at Phoenix weather stations changed over 30 years?",
    sources: uses("NOAA"),
  },
  {
    who: "Agricultural analysts",
    prompt: "How have corn yields and prices in Iowa changed over the last ten years?",
    sources: uses("USDA NASS"),
  },
];

const communities = [
  {
    who: "Housing advocates",
    prompt: "What are fair market rents and income limits in Travis County, and how do they compare with median income?",
    sources: uses("HUD", "Census"),
  },
  {
    who: "Local reporters",
    prompt: "How have violent crime rates in my state changed over the last ten years?",
    sources: uses("FBI"),
  },
  {
    who: "College counselors",
    prompt: "Compare cost, graduation rate and median earnings for public universities in Texas.",
    sources: uses("College Scorecard"),
  },
  {
    who: "Education researchers",
    prompt: "How do 8th grade math scores compare across states since 2019?",
    sources: uses("NAEP"),
  },
  {
    who: "Consumer advocates",
    prompt: "Which banks draw the most mortgage complaints, and how do they respond?",
    sources: uses("CFPB"),
  },
  {
    who: "Car buyers",
    prompt: "Are there open recalls or common complaints for a 2020 Honda CR-V?",
    sources: uses("NHTSA"),
  },
  {
    who: "Workplace safety reporters",
    prompt: "What OSHA inspections and violations has this employer had in the last three years?",
    sources: uses("DOL"),
  },
];

const builders = [
  {
    who: "AI agent builders",
    prompt: "Every morning, summarize new Federal Register rules for the EPA and FDA.",
    sources: uses("Federal Register", "EPA", "FDA"),
  },
  {
    who: "Government contractors",
    prompt: "What hourly rates do federal contracts pay senior software engineers, and which agencies buy the most IT services?",
    sources: uses("GSA CALC", "USAspending"),
  },
  {
    who: "Patent teams",
    prompt: "List this company's pending patent applications and any PTAB challenges against its patents.",
    sources: uses("USPTO"),
  },
  {
    who: "Dashboard developers",
    prompt: "Pull unemployment by state every month into my own dashboard, with no MCP client involved.",
    sources: uses("BLS"),
  },
];
</script>

# Use cases

One server answers questions that would otherwise take a different API, key and client for each agency. These are
examples: every prompt below runs against live official data, and each result lists its sources.

## Money and politics

Follow the money across agencies in one conversation. See the [showcases](/guide/worst-case-analysis) for
full-length examples.

<UseCaseGrid :items="politics" />

## Economy and markets

Pull official time series, company filings and regional accounts with sources attached.

<UseCaseGrid :items="economy" />

## Health and science

Connect spending, safety reports, trials and outcomes.

<UseCaseGrid :items="health" />

## Environment, energy and weather

Combine pollution, energy, hazard and climate records for a place.

<UseCaseGrid :items="environment" />

## Communities, housing and education

Answer local questions with federal data.

<UseCaseGrid :items="communities" />

## Building with it

Give agents and apps government data without writing integrations: point them at the [hosted server](/hosted/),
or call the [TypeScript SDK](/guide/sdk-usage) directly.

<UseCaseGrid :items="builders" />
