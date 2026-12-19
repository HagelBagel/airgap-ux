-- migrate:up

-- Deleting a project or user failed once a participant had segments: the
-- participants row is removed by the cascade before the cascade through
-- transcripts has removed the segments, and this NO ACTION check fired first.
-- Deferring the check to commit lets the whole cascade finish before it runs.
-- Deleting a participant on its own is still rejected at commit.
ALTER TABLE segments
DROP CONSTRAINT segments_participant_id_project_id_fkey;

ALTER TABLE segments
ADD CONSTRAINT segments_participant_id_project_id_fkey
FOREIGN KEY (participant_id, project_id) REFERENCES participants (id, project_id)
DEFERRABLE INITIALLY DEFERRED;

-- migrate:down

ALTER TABLE segments
DROP CONSTRAINT segments_participant_id_project_id_fkey;

ALTER TABLE segments
ADD CONSTRAINT segments_participant_id_project_id_fkey
FOREIGN KEY (participant_id, project_id) REFERENCES participants (id, project_id);
