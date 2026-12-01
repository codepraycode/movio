# One input box, three identifiers: how top-up money could go to the wrong wallet

> Draft. Publish only after the fix is deployed.

MovIO is a campus transport project with a prepaid wallet. Anyone can top up a wallet on the website without logging in: type who it's for, pay, done. I was adding usernames to that box, next to email and matric number, and found that the box was already broken.

## The bug

The lookup was one line of SQL:

```sql
SELECT user_id, ... FROM users WHERE matric_no = upper($1) OR email = lower($1)
```

It looks harmless, and the query is parameterized, so there is no injection. The problem is what the columns allow:

- `email` is unique and has to look like an email.
- `matric_no` is unique too, but it is **free text that nobody verifies**.

Unique *within* each column says nothing about uniqueness *across* them. So I made two accounts and had one set its matric number to the other's email address. Then I topped up that email. The credits went to the impostor.

The query matched two rows, the code took the first, and "first" in a query with no `ORDER BY` is whatever the database happens to return.

## The fix

1. **Let the shape of the input pick the column.** Text starting with `@` searches usernames only. Other text containing `@` searches emails only. Anything else searches usernames and matric numbers.
2. **Keep the namespaces apart when data is written.** Usernames must start with a letter and can't contain `@` or `/`. Matric numbers can't contain `@`. A username can't equal another account's matric number.
3. **Never guess where money goes.** The query asks for two rows. If it gets two, the request is refused.

The third rule matters because the second is checked in application code: two writes at the same moment, or a hand-edited row, could still create an overlap.

## A second leak behind the first

The page only ever showed a first name, so I believed the lookup leaked nothing else. But the server started each payment using the **account owner's** email, and handed the payer's browser the payment provider's access code. In test mode, that code alone, with no secret key, was enough to read the email back. Anyone who could guess a username could collect the address behind it.

Now the payer types their own email for the receipt, and the lookup doesn't even select the owner's.

I also added a limit on lookups. Successful top-ups barely count against it, because many students share one network address.

## What I took from it

- When one input accepts several kinds of identifier, test them against each other, not just each on its own.
- Any unverified field used to find an account is an attack surface.
- "We only return a name" has to include what your third parties return on your behalf.
- Write the exploit before the fix. Two accounts and one request turned a vague worry into a certainty.
