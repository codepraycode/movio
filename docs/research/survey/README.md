# MovIO student transport survey (June 2026)

The raw responses to the MovIO survey of FUTA students: the evidence behind the problem statement in Chapter 1 and the requirements in Chapter 3 of the project report.

| | |
| --- | --- |
| File | [`moviosurvey20260630.csv`](moviosurvey20260630.csv) |
| Responses | 104 |
| Collected | 24–30 June 2026 (timestamps in UTC) |
| Exported | 30 June 2026, from the Supabase table `survey_responses` |
| Instrument | The survey page of the MovIO website (questions in [`website/src/lib/survey.ts`](../../../website/src/lib/survey.ts)) |
| SHA-256 | `a080f147b1a4453bacae4bd6a2f156516a0dee80aad0355982e3a1f3673161b2` |

The file is the export exactly as downloaded. Do not edit it; derive cleaned copies elsewhere.

## Anonymity

Respondents were told their answers were anonymous. The file holds no names, emails, phone numbers or matric numbers. The optional waitlist details (name and email) were stored in a separate table and are **not** included here. The two free-text columns (`biggest_problem`, `additional_comments`) are published as written.

## Headline figures

Computed from this file (n = 104):

- 78% rely mainly on the shuttle (81).
- 70% rarely or never know when their next ride will arrive (73).
- 81% have missed a lecture or arrived late because of campus transport (84).
- 89% have overpaid because no change was available (93).
- Overall satisfaction: mean 2.70 on a 1–5 scale.
- 99% would definitely or probably use tap-to-pay (103).
- 49% weren't sure whether their phone supports NFC (51); 39% said it does (41); 12% said it doesn't (12).

## Columns

Multi-select answers are joined with `; `. Ratings are integers 1–5; a blank means the respondent skipped it. Free-text answers may contain line breaks inside quoted fields.

| Column | Question | Answers |
| --- | --- | --- |
| `id` | Response ID (random UUID) | |
| `created_at` | Time submitted (UTC) | |
| `study_level` | What is your current level of study at FUTA? | 100–500 Level, Postgraduate |
| `transport_frequency` | How often do you use campus transport (shuttle, Keke or cab) to get around FUTA? | Daily, Several times a week, Occasionally, Rarely, Never (ended the survey early; none in the file) |
| `transport_modes` | Which of these do you actually use to move around FUTA? (select all) | Shuttle (campus bus), Keke (tricycle), Cab / taxi |
| `primary_mode` | And which one do you rely on the most? | as above, or "It varies — depends on the day" |
| `wait_time` | On a typical day, how long do you usually wait to get a ride? | Less than 5, 5–10, 11–20, 21–30, More than 30 minutes |
| `arrival_awareness` | While waiting, do you have any way of knowing when your next ride will actually arrive? | Yes always, Sometimes, Rarely, No never |
| `late_for_lecture` | Have you ever missed a lecture or arrived late because of campus transport? | Yes frequently, Yes occasionally, Rarely, Never |
| `full_bus_experience` | Have you ever been left stranded: a full shuttle, or no Keke/cab available? | Yes frequently, Yes occasionally, Rarely, Never (none) |
| `change_problem` | Have you ever overpaid because the driver couldn't give you change? | Yes frequently, Yes occasionally, Rarely, No never, I always pay with exact change |
| `shuttle_rating` | Rating of the shuttle (optional) | 1–5 |
| `keke_rating` | Rating of the Keke (optional) | 1–5 |
| `cab_rating` | Rating of the cab (optional) | 1–5 |
| `satisfaction_score` | Overall, how satisfied are you with campus transport at FUTA? | 1 Very dissatisfied to 5 Very satisfied |
| `biggest_problem` | In your own words, what's the biggest problem you face getting around FUTA? (optional) | free text |
| `has_nfc` | Does your smartphone support NFC (contactless tap)? | Yes, No, I'm not sure |
| `live_tracking_usefulness` | If an app showed vehicles' real-time location on a map, how useful would that be? | Extremely, Very, Somewhat useful, Not useful (none) |
| `tap_to_board_interest` | If you could tap your student ID or phone to pay instead of cash, would you use it? | Yes definitely, Probably yes, Not sure (none), Probably not (none), No |
| `desired_features` | Which features would matter most in a campus transport app? (up to 3) | Tap-to-pay, live map, ETA at my stop, nearby-ride notification, how full rides are, schedules/routes/fares |
| `app_comfort` | How comfortable are you using mobile apps for payments and navigation? | Very comfortable, Comfortable, Neutral, Uncomfortable, Very uncomfortable (none) |
| `additional_comments` | Any other thoughts on campus transport or features you'd like? (optional) | free text |

The exact wording and every answer option are in [`website/src/lib/survey.ts`](../../../website/src/lib/survey.ts). "(none)" marks an option that was offered but chosen by no one.

## Citing

Olusola, P. O., & Jimoh, I. T. (2026). *MovIO student transport survey, Federal University of Technology, Akure* [Data set, n = 104]. https://github.com/codepraycode/movio/tree/main/docs/research/survey
