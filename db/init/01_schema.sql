-- Структура БД StudyHub (выгружено из рабочей базы: pg_dump --schema-only).
-- Выполняется автоматически при первом запуске контейнера db (docker compose).
--
-- PostgreSQL database dump
--


-- Dumped from database version 18.6
-- Dumped by pg_dump version 18.6

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: material; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.material (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    space_id uuid,
    subject_id uuid NOT NULL,
    user_id uuid NOT NULL,
    is_public boolean DEFAULT false NOT NULL,
    title text NOT NULL,
    file_url text,
    file_type text,
    authors text,
    description text,
    preview_structure jsonb,
    page_count integer CONSTRAINT material_page_count_check CHECK (page_count >= 0),
    file_size_bytes bigint CONSTRAINT material_file_size_bytes_check CHECK (file_size_bytes >= 0),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: space; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.space (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    title text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    is_public boolean DEFAULT false NOT NULL
);


--
-- Name: space_subscription; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.space_subscription (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    space_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: subject; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.subject (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL
);


--
-- Name: summary; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.summary (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    material_id uuid NOT NULL,
    content text NOT NULL,
    length text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: test; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    space_id uuid NOT NULL,
    material_id uuid,
    title text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    payload jsonb,
    source_test_id uuid,
    CONSTRAINT test_payload_object_check CHECK (payload IS NULL OR jsonb_typeof(payload) = 'object'),
    CONSTRAINT test_source_not_self_check CHECK (source_test_id IS NULL OR source_test_id <> id),
    CONSTRAINT test_space_id_source_test_id_key UNIQUE (space_id, source_test_id)
);


--
-- Name: test_attempt; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.test_attempt (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    test_id uuid NOT NULL,
    user_id uuid NOT NULL,
    score numeric(5,2),
    completed_at timestamp with time zone,
    answers jsonb,
    result jsonb,
    CONSTRAINT test_attempt_answers_array_check CHECK (answers IS NULL OR jsonb_typeof(answers) = 'array'),
    CONSTRAINT test_attempt_result_object_check CHECK (result IS NULL OR jsonb_typeof(result) = 'object')
);


--
-- Name: material material_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material
    ADD CONSTRAINT material_pkey PRIMARY KEY (id);


--
-- Name: space space_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.space
    ADD CONSTRAINT space_pkey PRIMARY KEY (id);


--
-- Name: space_subscription space_subscription_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.space_subscription
    ADD CONSTRAINT space_subscription_pkey PRIMARY KEY (id);


--
-- Name: space_subscription space_subscription_user_id_space_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.space_subscription
    ADD CONSTRAINT space_subscription_user_id_space_id_key UNIQUE (user_id, space_id);


--
-- Name: subject subject_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subject
    ADD CONSTRAINT subject_name_key UNIQUE (name);


--
-- Name: subject subject_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subject
    ADD CONSTRAINT subject_pkey PRIMARY KEY (id);


--
-- Name: summary summary_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.summary
    ADD CONSTRAINT summary_pkey PRIMARY KEY (id);


--
-- Name: test_attempt test_attempt_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_attempt
    ADD CONSTRAINT test_attempt_pkey PRIMARY KEY (id);


--
-- Name: test test_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test
    ADD CONSTRAINT test_pkey PRIMARY KEY (id);


--
-- Name: material material_space_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material
    ADD CONSTRAINT material_space_id_fkey FOREIGN KEY (space_id) REFERENCES public.space(id) ON DELETE SET NULL;


--
-- Name: material material_subject_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.material
    ADD CONSTRAINT material_subject_id_fkey FOREIGN KEY (subject_id) REFERENCES public.subject(id);


--
-- Name: space space_subject_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.space
    ADD CONSTRAINT space_subject_id_fkey FOREIGN KEY (subject_id) REFERENCES public.subject(id);


--
-- Name: space_subscription space_subscription_space_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.space_subscription
    ADD CONSTRAINT space_subscription_space_id_fkey FOREIGN KEY (space_id) REFERENCES public.space(id) ON DELETE CASCADE;


--
-- Name: summary summary_material_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.summary
    ADD CONSTRAINT summary_material_id_fkey FOREIGN KEY (material_id) REFERENCES public.material(id) ON DELETE CASCADE;


--
-- Name: test_attempt test_attempt_test_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test_attempt
    ADD CONSTRAINT test_attempt_test_id_fkey FOREIGN KEY (test_id) REFERENCES public.test(id) ON DELETE CASCADE;


--
-- Name: test test_material_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test
    ADD CONSTRAINT test_material_id_fkey FOREIGN KEY (material_id) REFERENCES public.material(id) ON DELETE SET NULL;


--
-- Name: test test_space_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.test
    ADD CONSTRAINT test_space_id_fkey FOREIGN KEY (space_id) REFERENCES public.space(id) ON DELETE CASCADE;


--
-- Связи пространств с существующими материалами. Оригинал остаётся у автора.
CREATE TABLE public.space_material (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    space_id uuid NOT NULL,
    material_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT space_material_space_id_material_id_key
        UNIQUE (space_id, material_id),

    CONSTRAINT space_material_space_id_fkey
        FOREIGN KEY (space_id)
        REFERENCES public.space(id) ON DELETE CASCADE,

    CONSTRAINT space_material_material_id_fkey
        FOREIGN KEY (material_id)
        REFERENCES public.material(id) ON DELETE CASCADE
);

-- Общая выжимка пространства: одна актуальная запись с полным результатом ML.
CREATE TABLE public.space_summary (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    space_id uuid NOT NULL,
    payload jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT space_summary_pkey PRIMARY KEY (id),
    CONSTRAINT space_summary_space_id_key UNIQUE (space_id),
    CONSTRAINT space_summary_space_id_fkey
        FOREIGN KEY (space_id) REFERENCES public.space(id) ON DELETE CASCADE,
    CONSTRAINT space_summary_payload_object_check
        CHECK (jsonb_typeof(payload) = 'object')
);


-- Test generation, source tracking and durable attempts.
ALTER TABLE public.test ADD CONSTRAINT test_source_test_id_fkey
    FOREIGN KEY (source_test_id) REFERENCES public.test(id) ON DELETE SET NULL;
CREATE INDEX test_space_created_idx ON public.test (space_id, created_at DESC, id);

CREATE TABLE public.test_material (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    test_id uuid NOT NULL,
    material_id uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT test_material_pkey PRIMARY KEY (id),
    CONSTRAINT test_material_test_id_material_id_key UNIQUE (test_id, material_id),
    CONSTRAINT test_material_test_id_fkey
        FOREIGN KEY (test_id) REFERENCES public.test(id) ON DELETE CASCADE,
    CONSTRAINT test_material_material_id_fkey
        FOREIGN KEY (material_id) REFERENCES public.material(id) ON DELETE SET NULL
);

-- NULL сохраняет факт потери источника: такой тест нельзя раскрывать как публичный.
CREATE INDEX test_material_material_id_idx ON public.test_material (material_id);

CREATE INDEX test_attempt_test_user_completed_idx ON public.test_attempt (test_id, user_id, completed_at DESC, id);

CREATE INDEX material_user_created_id_idx
    ON public.material (user_id, created_at DESC, id DESC);

CREATE INDEX material_pending_preview_structure_idx
    ON public.material (created_at DESC, id DESC)
    WHERE preview_structure IS NULL AND file_url IS NOT NULL AND file_type IN ('pdf', 'docx', 'txt');

-- PostgreSQL database dump complete
--


-- Background heavy operations (task 83).
CREATE TABLE IF NOT EXISTS public.background_job (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    kind text NOT NULL,
    status text NOT NULL DEFAULT 'queued',
    space_id uuid REFERENCES public.space(id) ON DELETE SET NULL,
    material_id uuid REFERENCES public.material(id) ON DELETE SET NULL,
    payload jsonb NOT NULL,
    result jsonb,
    error jsonb,
    run_token uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    started_at timestamptz,
    heartbeat_at timestamptz,
    finished_at timestamptz,
    expires_at timestamptz NOT NULL,
    CONSTRAINT background_job_kind_check CHECK (kind IN ('summary', 'test', 'summary_pdf', 'material_parse')),
    CONSTRAINT background_job_status_check CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
    CONSTRAINT background_job_payload_check CHECK (jsonb_typeof(payload) = 'object'),
    CONSTRAINT background_job_result_check CHECK (result IS NULL OR jsonb_typeof(result) = 'object'),
    CONSTRAINT background_job_error_check CHECK (error IS NULL OR jsonb_typeof(error) = 'object')
);

CREATE INDEX IF NOT EXISTS background_job_queue_idx ON public.background_job (status, created_at, id);
CREATE INDEX IF NOT EXISTS background_job_owner_idx ON public.background_job (user_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS background_job_active_target_key
    ON public.background_job (user_id, kind, coalesce(space_id, material_id))
    WHERE status IN ('queued', 'running');
