-- 자동 시험용 기본 표 (users · box_claims · user_items · user_discoveries · rebirth_history)
-- 이 다섯 표는 마이그레이션(001~) 이전에 만들어져서 migrations/에 만드는 SQL이 없습니다.
-- 운영 DB(Neon)의 실제 구조를 주간 백업(.github/workflows/backup.yml) 실행 기록에서 그대로 옮긴 것입니다. (2026-12-01, PostgreSQL 18)
-- 마이그레이션으로 나중에 더한 칸도 이미 들어 있습니다(마이그레이션은 IF NOT EXISTS라 다시 적용해도 안전).
-- 시험 DB는 매번 빈 DB에서 시작하므로 이 파일을 한 번 실행한 뒤 서버가 migrations/를 적용합니다.
-- 운영 구조가 바뀌면 백업 실행 기록의 "기본 표 구조"로 다시 맞추십시오.
-- 참고(운영 그대로): box_claims.user_id·last_opened_at, users.created_at 은 text 형식입니다.

CREATE TABLE public.box_claims (
    id integer NOT NULL,
    user_id text,
    last_opened_at text,
    total_treasure bigint,
    completion_bonus_claimed boolean DEFAULT false NOT NULL,
    last_income_collected_at timestamp without time zone DEFAULT now() NOT NULL,
    rebirth_count integer DEFAULT 0 NOT NULL,
    run_started_at timestamp without time zone DEFAULT now() NOT NULL,
    box_charges integer DEFAULT 1 NOT NULL,
    last_charge_calculated_at timestamp without time zone DEFAULT now() NOT NULL,
    mode character varying(20) DEFAULT 'record'::character varying NOT NULL,
    mythic_pity integer DEFAULT 0 NOT NULL,
    upgrade_income integer DEFAULT 0 NOT NULL,
    upgrade_charge_speed integer DEFAULT 0 NOT NULL,
    upgrade_capacity integer DEFAULT 0 NOT NULL,
    upgrade_luck integer DEFAULT 0 NOT NULL,
    auto_open_unlocked boolean DEFAULT false NOT NULL,
    auto_open_enabled boolean DEFAULT false NOT NULL,
    auto_craft_unlocked boolean DEFAULT false NOT NULL,
    auto_craft_enabled boolean DEFAULT false NOT NULL,
    prestige_points integer DEFAULT 0 NOT NULL,
    run_gold_earned bigint DEFAULT 0 NOT NULL,
    last_active_at timestamp with time zone DEFAULT now() NOT NULL,
    auto_open_remaining_ms bigint DEFAULT 0 NOT NULL,
    prestige_perks jsonb DEFAULT '{}'::jsonb NOT NULL,
    golden_box_next_at timestamp with time zone,
    income_boost_until timestamp with time zone,
    lifetime_stats jsonb DEFAULT '{}'::jsonb NOT NULL,
    achievements_claimed jsonb DEFAULT '{}'::jsonb NOT NULL,
    locked_items jsonb DEFAULT '[]'::jsonb NOT NULL,
    season integer DEFAULT 2 NOT NULL,
    run_splits jsonb DEFAULT '[]'::jsonb NOT NULL,
    best_splits jsonb DEFAULT '[]'::jsonb NOT NULL,
    best_run_ms bigint,
    sealed_mythics jsonb DEFAULT '[]'::jsonb NOT NULL,
    mythic_choice_boxes integer DEFAULT 0 NOT NULL,
    collector_rank_rewarded integer DEFAULT 0 NOT NULL,
    mythic_shards integer DEFAULT 0 NOT NULL,
    mythic_awaken jsonb DEFAULT '{}'::jsonb NOT NULL,
    daily_missions jsonb DEFAULT '{}'::jsonb NOT NULL,
    skill_cooldowns jsonb DEFAULT '{}'::jsonb NOT NULL,
    skill_buffs jsonb DEFAULT '{}'::jsonb NOT NULL,
    upgrade_research integer DEFAULT 0 NOT NULL,
    box_enhance integer DEFAULT 0 NOT NULL,
    CONSTRAINT box_claims_charges_range CHECK (((box_charges >= 0) AND (box_charges <= 1000))),
    CONSTRAINT box_claims_gold_nonneg CHECK ((total_treasure >= 0)),
    CONSTRAINT box_claims_mode_check CHECK (((mode)::text = ANY ((ARRAY['record'::character varying, 'collection'::character varying])::text[]))),
    CONSTRAINT box_claims_pity_nonneg CHECK ((mythic_pity >= 0))
);

ALTER TABLE public.box_claims ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.box_claims_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.rebirth_history (
    id integer NOT NULL,
    user_id integer NOT NULL,
    rebirth_number integer NOT NULL,
    duration_ms bigint NOT NULL,
    completed_at timestamp without time zone DEFAULT now() NOT NULL,
    mode character varying(20) DEFAULT 'record'::character varying NOT NULL,
    season integer DEFAULT 1 NOT NULL,
    CONSTRAINT rebirth_history_mode_check CHECK (((mode)::text = ANY ((ARRAY['record'::character varying, 'collection'::character varying])::text[])))
);

CREATE SEQUENCE public.rebirth_history_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.rebirth_history_id_seq OWNED BY public.rebirth_history.id;

CREATE TABLE public.user_discoveries (
    id integer NOT NULL,
    user_id integer NOT NULL,
    item_key character varying(50) NOT NULL,
    first_discovered_at timestamp without time zone DEFAULT now() NOT NULL,
    mode character varying(20) DEFAULT 'record'::character varying NOT NULL,
    CONSTRAINT user_discoveries_mode_check CHECK (((mode)::text = ANY ((ARRAY['record'::character varying, 'collection'::character varying])::text[])))
);

CREATE SEQUENCE public.user_discoveries_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.user_discoveries_id_seq OWNED BY public.user_discoveries.id;

CREATE TABLE public.user_items (
    id integer NOT NULL,
    user_id integer NOT NULL,
    item_key character varying(50) NOT NULL,
    count integer DEFAULT 1 NOT NULL,
    first_obtained_at timestamp without time zone DEFAULT now() NOT NULL,
    mode character varying(20) DEFAULT 'record'::character varying NOT NULL,
    CONSTRAINT user_items_count_nonneg CHECK ((count >= 0)),
    CONSTRAINT user_items_mode_check CHECK (((mode)::text = ANY ((ARRAY['record'::character varying, 'collection'::character varying])::text[])))
);

CREATE SEQUENCE public.user_items_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.user_items_id_seq OWNED BY public.user_items.id;

CREATE TABLE public.users (
    id integer NOT NULL,
    email text,
    password_hash text,
    nickname text,
    created_at text,
    active_mode character varying(20) DEFAULT 'record'::character varying NOT NULL,
    transcend_count integer DEFAULT 0 NOT NULL,
    email_verified_at timestamp with time zone,
    email_verify_rewarded boolean DEFAULT false NOT NULL,
    attendance jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT users_active_mode_check CHECK (((active_mode)::text = ANY ((ARRAY['record'::character varying, 'collection'::character varying])::text[])))
);

ALTER TABLE public.users ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.users_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

ALTER TABLE ONLY public.rebirth_history ALTER COLUMN id SET DEFAULT nextval('public.rebirth_history_id_seq'::regclass);

ALTER TABLE ONLY public.user_discoveries ALTER COLUMN id SET DEFAULT nextval('public.user_discoveries_id_seq'::regclass);

ALTER TABLE ONLY public.user_items ALTER COLUMN id SET DEFAULT nextval('public.user_items_id_seq'::regclass);

ALTER TABLE ONLY public.box_claims
    ADD CONSTRAINT box_claims_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.box_claims
    ADD CONSTRAINT box_claims_user_id_mode_key UNIQUE (user_id, mode);

ALTER TABLE ONLY public.rebirth_history
    ADD CONSTRAINT rebirth_history_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.user_discoveries
    ADD CONSTRAINT user_discoveries_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.user_discoveries
    ADD CONSTRAINT user_discoveries_user_id_mode_item_key_key UNIQUE (user_id, mode, item_key);

ALTER TABLE ONLY public.user_items
    ADD CONSTRAINT user_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.user_items
    ADD CONSTRAINT user_items_user_id_mode_item_key_key UNIQUE (user_id, mode, item_key);

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);

CREATE UNIQUE INDEX users_email_unique_idx ON public.users USING btree (email);

ALTER TABLE ONLY public.rebirth_history
    ADD CONSTRAINT rebirth_history_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);

ALTER TABLE ONLY public.user_discoveries
    ADD CONSTRAINT user_discoveries_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);

ALTER TABLE ONLY public.user_items
    ADD CONSTRAINT user_items_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);
