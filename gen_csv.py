import csv, random

random.seed(42)

names = ["Ava Chen", "Liam Novak", "Noah Khan", "Emma Ruiz", "Olivia Park",
         "Mason Lee", "Sophia Diaz", "Lucas Wang", "Mia Torres", "Ethan Cole"]
departments = ["Engineering", "Data Science", "Product Design", "Customer Support",
               "Sales Ops", "Marketing", "Finance", "People Ops"]
projects = ["Atlas Migration", "Nova Dashboard", "Pixel Redesign", "Quartz Pipeline",
            "Falcon Rollout", "Zephyr Revamp", "Orbit Launch", "Harbor Sync"]
statuses = ["Open", "In Progress", "Blocked", "Done", "On Hold"]
cities = ["Berlin", "San Jose", "Toronto", "Lisbon", "Austin", "Dublin", "Osaka", "Oslo"]
countries = ["Germany", "United States", "Canada", "Portugal", "Ireland", "Japan", "Norway"]
descriptions = ["needs review", "awaiting feedback", "high impact", "quick win",
                "tech debt", "customer facing", "internal tool", "nice to have"]
categories = ["Backend", "Frontend", "Analytics", "Infra", "Research", "Growth"]
regions = ["EMEA", "North America", "APAC", "LATAM"]
leads = ["Grace Hopper", "Alan Turing", "Katherine Johnson", "Dennis Ritchie",
         "Ada Lovelace", "Linus Torvalds"]
notes = ["follow up soon", "pending budget", "scope unclear", "ready to ship",
         "waiting on vendor", "needs more data"]

header = ["id", "name", "department", "age", "score", "project_title", "status",
          "priority", "city", "country", "quantity", "description", "rating",
          "category", "region", "tickets", "team_lead", "notes", "revenue", "year"]

rows = []
for i in range(1, 51):
    rows.append([
        i,
        random.choice(names),
        random.choice(departments),
        random.randint(22, 60),
        random.randint(0, 100),
        random.choice(projects),
        random.choice(statuses),
        random.randint(1, 5),
        random.choice(cities),
        random.choice(countries),
        random.randint(1, 500),
        random.choice(descriptions),
        random.randint(1, 10),
        random.choice(categories),
        random.choice(regions),
        random.randint(0, 250),
        random.choice(leads),
        random.choice(notes),
        random.randint(1000, 999999),
        random.randint(2018, 2026),
    ])

with open("data.csv", "w", newline="") as f:
    w = csv.writer(f)
    w.writerow(header)
    w.writerows(rows)

print("wrote data.csv with", len(rows), "rows and", len(header), "columns")
