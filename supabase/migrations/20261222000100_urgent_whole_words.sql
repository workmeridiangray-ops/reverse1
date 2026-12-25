-- Urgent-phrase matching: every phrase needs a word boundary on both sides, common misspellings
-- are listed, and a seizure written as "he is fitting" is caught again (20261114000500 matched only
-- "having a fit") without flagging "fitting in an appointment".
-- Threads already flagged keep their flag, and old messages are not re-checked.
-- PLACEHOLDER: the phrases still need clinician review.

-- mirrors looksUrgent() in lib/rules/messaging.ts
create or replace function app.looks_urgent(p_text text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(bool_or(
    regexp_replace(
      translate(p_text, chr(8216) || chr(8217) || chr(700) || chr(180) || chr(96), repeat(chr(39), 5)),
      '[ \t\r\n' || chr(160) || ']+', ' ', 'g'
    ) ~* ('(^|[^a-z0-9])(' || pattern || ')($|[^a-z0-9])')), false)
  from unnest(array[
    'chest ?(pains?|painful|pian|tightness|tighness|tightening)',
    '(can['' ]?t|carn''?t|cann?ot|can not|unable to) br(ea|ee|e)th(e|es|s|ing)?',
    '(diff?icult?y|difficulity|trouble|truble|struggling|strugling) (to )?br(ea|ee|e)th(e|es|ing)?',
    'short(ness?)? of br(ea|ee|e)th(e|es|s|ing)?',
    '(severe|sever|heavy|uncontrolled) bl(ee|ea|e)ding|bl(ee|ea|e)ding (heavily|heavly|badly|a ?lot)|won''?t stop bl(ee|ea|e)ding',
    'suicid[a-z]*|sucid(e|al)|suicde|suisid(e|al)|kill (my ?self|me)|end (my life|it all)|self[- ]?harm(s|ed|ing)?|over[- ]?dos(e|es|ed|ing)',
    'uncon(sc|c|s)i?ous|unresponsive(ness)?|pass?ed out|coll?apsed|collasped|s(ei|ie|e)[zs]ures?|having (a )?fit',
    '(is|are|am|was|were|been|started|starting|began|keeps|keeps on|kept|still|just|found|stopped|[a-z]+''s|hes|shes|he|she|they|son|daughter|child|baby|toddler|kid|boy|girl|brother|sister|friend|patient|husband|wife|partner|mum|mom|dad|mother|father|grandma|grandad|grandmother|grandfather) fitt?ing(?! (me|us|him|her|them|you|it|that|into|well|nicely|perfectly|properly|fine|in (with|around|between|an?( [a-z]+)? (appointment|visit|slot|check-?up)))([^a-z0-9]|$))|fitt?ing (uncontrollably|on the floor|since|(for )?[a-z0-9]+ (seconds|secs|minutes|mins))',
    '(^ ?|[a-z0-9]*[.!?,;] ?)fitt?ing(?= ?([.!?,;]|$))',
    'strokes?(?! of (midnight|luck))|storke|(had|having) a stoke|face (is )?droo?ping|slurr?ed spe(e|a)ch',
    'ana(ph|f)[yia]l+a[a-z]*|throat (is )?(closing|swelling|sweling)|(tongue|tounge|lips?|face) (is |are )?(swell?(s|ed|ing)?|swollen)',
    'h(ea|a)rt ?att?acks?'
  ]) as pattern
$$;
