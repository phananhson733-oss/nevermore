-- @input  -- task_center.dramas.audience from 0003
-- @output -- a drama's Category (内容分类): male, female, bl, gl or general, null when nobody said
-- @pos    -- ninth migration of gengrowth_tasks: what the Category filter on /tasks offers
-- 一旦本文件被更新，务必更新开头注释及所属文件夹的 _DIR.md
--
-- 0003's audience only knew female and male. The /tasks filter is now
-- Category, with BL (男男恋爱), GL (女女恋爱) and General (综合向) beside
-- them; the column keeps its name and every value it already holds.
--
-- The check only widens, so the image still running during the deploy,
-- which writes female or male, keeps inserting valid rows. Null still means
-- untagged: General is a choice someone made, not a default.

set local lock_timeout = '5s';

alter table task_center.dramas
  drop constraint dramas_audience_check,
  add constraint dramas_audience_check
    check (audience is null or audience in ('male', 'female', 'bl', 'gl', 'general'));
