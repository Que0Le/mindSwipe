-- A few cards with LaTeX maths, in a Lincoln High playlist, to check rendering.
-- Optional and re-runnable (does nothing if the playlist exists).
do $seed$
declare
    pl  bigint;
    pid bigint;
    c   record;
    pos int := 0;
begin
    if exists (select 1 from public.playlist where tenant_id = 2 and slug = 'formeln-test') then
        return;
    end if;
    insert into public.playlist (tenant_id, slug, title, description, visibility)
    values (2, 'formeln-test', 'Formeln (Test)', 'Karten mit LaTeX-Formeln.', 'tenant')
    returning id into pl;

    for c in
        select * from (values
        (1, $q$Löse die Gleichung $x^2 - 5x + 6 = 0$.$q$,
            $j$[{"id":"c1","text":"$x_1 = 2,\\; x_2 = 3$"},{"id":"c2","text":"$x_1 = -2,\\; x_2 = -3$"},{"id":"c3","text":"$x = \\frac{5}{2}$"}]$j$,
            $j${"correct":["c1"],"explanation":"Mit der pq-Formel: $$x_{1,2} = \\frac{5}{2} \\pm \\sqrt{\\left(\\frac{5}{2}\\right)^2 - 6}$$"}$j$),
        (2, $q$Was ist $\frac{3}{4} + \frac{1}{8}$?$q$,
            $j$[{"id":"c1","text":"$\\frac{7}{8}$"},{"id":"c2","text":"$\\frac{4}{12}$"},{"id":"c3","text":"$0{,}875$"}]$j$,
            $j${"correct":["c1","c3"],"explanation":"$\\frac{3}{4} = \\frac{6}{8}$, also $\\frac{7}{8} = 0{,}875$."}$j$),
        (3, $q$Welches Gleichungssystem hat die Lösung $(1 \mid 2)$? $$\begin{cases} x + y = 3 \\ 2x - y = 0 \end{cases}$$$q$,
            $j$[{"id":"c1","text":"Das gezeigte"},{"id":"c2","text":"Keines"}]$j$,
            $j${"correct":["c1"],"explanation":"Einsetzen: $1 + 2 = 3$ und $2 \\cdot 1 - 2 = 0$."}$j$),
        (4, $q$Ein Heft kostet 2 \$ und ein Stift 1 \$. Welcher Term gibt den Preis für $h$ Hefte und $s$ Stifte an?$q$,
            $j$[{"id":"c1","text":"$2h + s$"},{"id":"c2","text":"$h + 2s$"},{"id":"c3","text":"$3(h + s)$"}]$j$,
            $j${"correct":["c1"],"explanation":"Jedes Heft zählt doppelt: $2h + s$."}$j$)
        ) as v(n, prompt, choices, answer)
        order by n
    loop
        insert into public.post (tenant_id, subject, topic, difficulty, locale, prompt, choices, answer, visibility, status)
        values (2, 'Mathematik', 'Formeln', 2, 'de', c.prompt, c.choices::jsonb, c.answer::jsonb, 'tenant', 'approved')
        returning id into pid;
        pos := pos + 1;
        insert into public.playlist_item (playlist_id, post_id, position) values (pl, pid, pos);
    end loop;
end $seed$;
