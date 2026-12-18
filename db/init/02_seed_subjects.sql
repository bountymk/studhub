-- Стартовые предметы для таблицы subject.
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

--
-- Data for Name: subject; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.subject VALUES ('2085453f-512e-4dd0-9c4e-a183c4f24e8f', 'Математика');
INSERT INTO public.subject VALUES ('b0e37b63-332f-43d2-8e2f-4163f6a8bd35', 'Физика');
INSERT INTO public.subject VALUES ('e17d7ee0-204c-4369-b2f3-4605b58907b6', 'Программирование / ИТ');

INSERT INTO public.subject (name) VALUES
    ('Биология'),
    ('Иностранные языки'),
    ('Химия'),
    ('Инженерия и электроника'),
    ('Экономика и финансы'),
    ('Менеджмент и бизнес'),
    ('Право и юриспруденция'),
    ('История и политология'),
    ('Философия и социология'),
    ('Психология и педагогика'),
    ('Медицина и анатомия'),
    ('Другое')
ON CONFLICT (name) DO NOTHING;
