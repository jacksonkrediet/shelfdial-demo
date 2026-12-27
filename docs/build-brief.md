# Retail availability: version 1 build brief

December 23, 2026 · Jackson Krediet

> This is the original plan, kept as written except for two edits: the employer isn't named, and one internal note at the end is left out. The project was renamed and changed as it went. See [what was cut](what-was-cut.md).

Build a small public website that tells a shopper how likely an item is to be in stock, and why, before they make the trip. Version 1 should take about four weeks at 8 to 10 hours a week.

## The problem

A store’s website says an item is in stock. The shopper drives over and the shelf is empty. The site showed a plain yes when the honest answer was “probably.”

- **Who it’s for:** someone deciding whether a trip for one item is worth it.
- **What they need:** a clear sense of how sure the store is, in time to change their plan.
- **What already exists:** Instacart [predicts availability](https://company.instacart.com/tech-innovation/how-instacart-modernized-the-prediction-of-real-time-availability-for-hundreds-of-millions-of-items-while-saving-costs) for its catalog and warns shoppers about some low-stock items. The prediction itself isn’t new.
- **What this project adds:** a tested answer to which way of showing uncertainty helps people decide.

Jackson developed the concept in Cornell’s product management certificate program in 2026. This is an independent build. Cornell and Jackson's employer have no part in it.

## What version 1 does

The whole product is one page that works on a phone:

1. The shopper picks a store, a product and the hour they plan to go.
2. The page shows the chance the item is in stock, such as “87% likely.”
3. One line says why, such as “In stock at 5 PM on 12 of the last 14 days.”
4. If the chance is low, the page suggests a better hour or another store.

A short “How this works” note covers the data source, its limits and the measured accuracy.

**Left out of version 1:** accounts, a phone app, live store data, maps, chat, AI-written text and AI agents. Add one only if user testing shows a need.

## Data

Use [FreshRetailNet-50K](https://huggingface.co/datasets/Dingdong-Inc/FreshRetailNet-50K), a public dataset of real fresh-grocery sales with hourly stock status. The [research paper](https://arxiv.org/abs/2505.16319v1) describes 863 products across 898 stores in 18 cities. The license is CC BY 4.0, so the site and the repo must credit it.

| Limit in the data | What to do about it |
| --- | --- |
| Stores and products are ID numbers with no names | Show made-up names and label them as made up |
| No deliveries or stock quantities | Never show a delivery date or units left |
| Stock status is the company’s record, not a shelf check | Say “in stock,” not “on the shelf” |
| The dataset page doesn’t define the 0 and 1 stock codes | Confirm the meaning before training anything |
| It covers one company in China over about 90 days in 2024 | Don’t claim the results apply to U.S. stores |

## Prediction

Predict whether one product at one store is in stock at a chosen hour, using only what was known by the end of the day before.

- **Start with a simple baseline:** the share of the last 14 days the item was in stock at that hour.
- **Then try one model:** logistic regression or gradient-boosted trees, using recent stock status, recent sales, hour and day of week.
- **Test on later dates:** train on the earlier weeks and hold back the last 14 days. Never mix the two.
- **Keep the simpler option if it wins:** if the model doesn’t beat the baseline, ship the baseline and say so.

Calculate the predictions ahead of time and save them in a file the page reads. Version 1 then needs no database, API key or paid AI model. Host it on Azure Static Web Apps, with the code on GitHub.

## How we’ll know it works

These targets are starting points. Set them before looking at the results, and publish the results even if they miss.

| Question | Measure | Target |
| --- | --- | --- |
| Is the percentage honest? | When it says 80% to 90%, how often the item was really in stock | Within 5 points of the average prediction |
| Is the model worth having? | Brier score (average prediction error, lower is better) against the baseline | Lower than the baseline |
| Do people understand it? | Testers who correctly explain the number | At least 4 of 5 |
| Is it quick? | Time for a first-time visitor to get an answer | Under 30 seconds |

## User test

Test with five people who shop for groceries and haven’t heard the idea. Show each person three versions, in a different order each time:

1. A plain “In stock”
2. A percentage: “87% likely”
3. Words plus a reason: “Very likely. In stock at 5 PM on 12 of the last 14 days”

For each version, ask “Would you make the trip?” and “What does this tell you?” Write down what they say, then change the page. Five people can expose confusing parts, but they can’t prove which version is best.

## Build order

Finish each step and get Jackson’s OK before starting the next.

1. **Week 1, clickable page:** build the full page with fake numbers. It’s done when Jackson can use it on a phone.
2. **Week 2, real prediction:** check the data, build the baseline, then try the model. It’s done when the accuracy table is filled in.
3. **Week 3, live site and testing:** connect the real predictions, put the site online and run the five user tests. It’s done when the notes are written up.
4. **Week 4, fixes and write-up:** fix what confused people, then finish the GitHub page. It’s done when the list below is checked off.

## Rules for the build

- Use nothing from Jackson's employer: no data, name, logo, screenshots or internal knowledge.
- Keep the repo private until launch. Never commit passwords or keys, because the history becomes public too.
- Don’t add features, agents or tools that aren’t in this brief without asking Jackson.
- Explain each major choice in plain words. Jackson has to be able to defend it in an interview.
- Report failed tests and weak results as they are.

## Ready to publish when

- [ ] The live link works on a phone and a computer
- [ ] Made-up names and data limits are stated on the page
- [ ] The dataset is credited on the site and in the repo
- [ ] The GitHub page opens with the problem, the live link and a screenshot
- [ ] The repo includes this brief, the accuracy results, the user test notes and what was cut
- [ ] Jackson’s portfolio story no longer says the concept hasn’t been built

## Decisions for Jackson

- [ ] Check the employer’s rules on side projects before the build starts
- [ ] Pick a product name
- [ ] Choose the five testers
