-- ============================================================
-- 30. ADD FAITHFUL TELUGU TRANSLATIONS / SCRIPT TO REVIEWS
-- Run in Supabase Dashboard → SQL Editor
--
-- Integrity & Idempotency:
--  • Preserves every real student's exact original words — no
--    fabricated claims or invented praise are added.
--  • Adds natural Telugu script / translation underneath each
--    review (labeled "తెలుగు:") so Telugu learners can read easily.
--  • Safe to run multiple times (skips rows already containing "తెలుగు:").
-- ============================================================

UPDATE public.lms_student_reviews AS r
SET quote = v.original_quote || E'\n\nతెలుగు: ' || v.telugu_text
FROM (
  VALUES
    (
      'Ragasree',
      'Madam classes very useful and we learned so much knowledge through madam classes.',
      'మేడం క్లాసులు చాలా ఉపయోగకరంగా ఉన్నాయి, మేడం క్లాసుల ద్వారా మేము చాలా విషయాలు నేర్చుకున్నాము.'
    ),
    (
      'Madhavi Voggu',
      'Chala baga cheptaru mam genuine ga ardam ayyelaga cheptaru mam chala hard working mam miru thank you mam',
      'చాలా బాగా చెప్తారు మ్యామ్, జెన్యూన్ గా అర్థమయ్యేలా చెప్తారు మ్యామ్. మీరు చాలా కష్టపడి చెప్తారు, థాంక్యూ మ్యామ్.'
    ),
    (
      'Sudha Karra',
      'Class chala bavundi madam',
      'క్లాస్ చాలా బాగుంది మేడం.'
    ),
    (
      'Subbalakshmi',
      'Chala baga cheparu ma''am me classes ante maa husband ventane join avamantaru meru antha baga cheptharu thank you ma''am',
      'చాలా బాగా చెప్పారు మ్యామ్. మీ క్లాసెస్ అంటే మా హస్బెండ్ వెంటనే జాయిన్ అవ్వమంటారు, మీరు అంత బాగా చెప్తారు. థాంక్యూ మ్యామ్.'
    ),
    (
      'Viswa Sahithi Bompada',
      'Good',
      'బాగుంది'
    ),
    (
      'Sowjanya Kalapatapu',
      'Excellent teaching mam, no words of your dedication',
      'అద్భుతంగా బోధించారు మ్యామ్, మీ అంకితభావానికి మాటలు లేవు.'
    ),
    (
      'Hima Varshini',
      'Excellent',
      'అద్భుతంగా ఉంది'
    ),
    (
      'Palacharla Seshumamba',
      'Class is simple and clear to understand the process of syndent bars',
      'సిండెట్ బార్స్ తయారీ విధానం అర్థం చేసుకోవడానికి క్లాస్ చాలా సులభంగా మరియు స్పష్టంగా ఉంది.'
    ),
    (
      'Mahalakshmi Naga Kumari',
      'Very nice',
      'చాలా బాగుంది'
    ),
    (
      'M. Srujana',
      'Good',
      'బాగుంది'
    ),
    (
      'C. Anusha Reddy',
      'Super class',
      'సూపర్ క్లాస్'
    ),
    (
      'T. Madhuri',
      'Good',
      'బాగుంది'
    ),
    (
      'Varna',
      'Easy to understand class',
      'సులభంగా అర్థమయ్యే క్లాస్.'
    )
    -- Uncomment below only if you enabled V Vijaya's 3-star review:
    -- ,('V Vijaya', 'Chaala Baaga chaypparu Madam', 'చాలా బాగా చెప్పారు మేడం.')
) AS v(name, original_quote, telugu_text)
WHERE lower(r.name) = lower(v.name)
  AND lower(r.quote) = lower(v.original_quote)
  AND position('తెలుగు:' IN r.quote) = 0;

-- Verify updated rows:
SELECT name, rating, quote
FROM public.lms_student_reviews
WHERE published = true
ORDER BY created_at DESC;
