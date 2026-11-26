import { appSchema, tableSchema } from '@nozbe/watermelondb';

// Mirrors the Azure SQL schema. server_id stores the integer PK from the server.
// is_synced tracks whether the local record has been pushed to the API.
// v3: added status to sites; added is_in_use/asset_type/manufacturer/model/serial_number/
//     picture_url/nameplate_photo_url to assemblies; added question_set_ids to checklist_instances.
// v4: no schema changes (version bump only; orphaned records cleanup).
// v5: added pinned_note to questions.
// v6: risk_evaluations hazard category and risk scoring fields are optional.
// v7: added is_library_item to risk_evaluations (authoritative library flag).
// v8: added structured machine metadata and structured risk-evaluation inputs.
// v9: added checklist_frameworks table; added framework_id to question_sets and checklist_instances.
// v10: added floor_plans and floor_plan_markers tables; added floor_plan_id/location_x/location_y to risk_evaluations.
// v11: added review_status, edited_reference, edited_hazard, edited_control to risk_evaluations (admin review workflow).
// v12: added photo_original_url to risk_evaluations (un-annotated hazard photo, kept for AI control illustrations).
// v13: added control_review_rounds and control_reviews (the return visit that reviews
//      controls were actually fitted); added control_review_round_id to risk_evaluations
//      for hazards first raised during such a visit.
// v14: control_reviews.verified_* renamed to actual_*. The superseded columns are
//      absent here on purpose — a fresh install never creates them, and an
//      upgraded device keeps them physically (WatermelonDB cannot drop a column)
//      but never reads or writes them, because this file is what defines the
//      fields. See migrations.ts v14 for why v13 above cannot simply be edited.
// v15: the customer spine reaches the device — customers, customer_sites, site_areas
//      and assessments, plus customer_id on sites, customer_site_id/area_id/status on
//      assemblies and status on machines. Phase 3 of the customer-centric restructure,
//      and the one release every mobile-visible change of that plan was batched into.
//      Job setup stops typing a customer and starts picking one, and a repeat round
//      ticks assets that already exist instead of creating new ones.
// v16: the digital notepad — notepad_notes (writable) and ce_projects (pull-only).
//      A scratchpad against a job, not a structured record: no asset, sub-machine,
//      evaluation or clause reference, because filing happens at the desk when the
//      entry is dragged into a real field. ce_projects arrives for one reason only —
//      a note can be taken on a CE job, and CE marking is otherwise desktop-only,
//      so without the register the job picker could not name one.
// v17: notepad_notes.photo_original_url — the un-annotated copy of a notepad
//      photo. Annotating flattens the strokes into photo_url, so without this
//      the clean image is destroyed the moment the assessor draws on it. Matches
//      risk_evaluations / control_reviews (v12), and the server column is
//      write-once (migration 056).
// v19: asset_model_capture_sets emptied — v18 reached test devices with a
//      lifecycle and a front-photo mirror that the server no longer accepts,
//      and a stale row there fails the whole sync push. See db/migrations.ts.
// v18: asset_model_capture_sets — a subject's 3D model photos (MESH_PLAN §4).
//      ONE row per asset or sub-machine holding up to four pictures: front,
//      left, right, back. The FRONT is the record photo, mirrored in, because
//      an assessor photographs a machine once; the other three are optional
//      supplementary angles taken in the same breath. A table rather than three
//      more columns on `machines` because these are inputs to a generator, not
//      part of the asset register everything else reads.

// v21: is_safety_function + required_performance_level on risk_evaluations
//      (server migration 076). NULL flag = "never set on this device"; the
//      server ignores both fields on push while it is NULL, so a row held
//      from before v21 cannot wipe a PL set on the desktop.

// v22: site routes (server migration 079, ROUTES_PLAN.md) — site_routes and
//      site_route_stops, plus latitude/longitude on assemblies. Built at the desk;
//      the phone marks stops arrived / done / skipped, reorders them and moves
//      them to another day, and hands each leg to Google Maps. Asset coordinates
//      are pull-only (the server drops them on push).

// v23: machine_category on assemblies (server migration 090) — a standalone
//      asset's own category, matched to HSE guidance like a sub-machine's.
//      Synced both ways. Existing rows get NULL until the next pull.

// v24: the job's numbered project (server migration 093, the Swimlane bridge).
//      project_pick is the offline picker (pull-only); sites gains project_id
//      (a push only ever fills a NULL server-side) and link_later_at (pulled
//      for the label, server-owned). Nothing
//      on screen changes until the server's bridge_phases reaches 1b. A one-time
//      flag in services/sync.ts re-pulls `sites` so back-filled links arrive.

// v25: safety_function_tests + safety_function_tests_notes on machines (server
//      migration 106). Synced both ways. NULL = not recorded.

// v26: library_source_eval_id on risk_evaluations (server migration 107). The
//      server eval_id of the library item whose wording was applied unchanged;
//      the AI lookup then never rewrites it. Pushed set-only, never cleared.

export default appSchema({
  version: 26,
  tables: [
    tableSchema({
      name: 'checklist_frameworks',
      columns: [
        { name: 'server_id',      type: 'number', isOptional: true },
        { name: 'framework_name', type: 'string' },
        { name: 'description',    type: 'string', isOptional: true },
        { name: 'applies_to',     type: 'string' },           // 'assembly' | 'site'
        { name: 'created_at',     type: 'number' },
        // No is_synced — static reference table, never pushed
        // No updated_at — treated same as question_sets
      ],
    }),
    // ---------------------------------------------------------------------
    // The customer spine (v15). Pull-only: a device reads the register and
    // never adds to it, because free-text customer entry here is what produced
    // 39 spellings of 17 customers. Somewhere genuinely new is left unpicked
    // and resolved by a human in the desktop queue.
    // ---------------------------------------------------------------------
    tableSchema({
      name: 'customers',
      columns: [
        { name: 'server_id', type: 'number', isOptional: true },
        { name: 'customer_name', type: 'string' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'project_pick',
      columns: [
        { name: 'server_id', type: 'number', isOptional: true },
        { name: 'project_number', type: 'string', isOptional: true },
        { name: 'name', type: 'string', isOptional: true },
        { name: 'customer_id', type: 'string', isOptional: true },
        { name: 'customer_name', type: 'string', isOptional: true },
        { name: 'is_open', type: 'boolean' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'customer_sites',
      columns: [
        { name: 'server_id', type: 'number', isOptional: true },
        { name: 'customer_id', type: 'string' },      // local UUID of customer
        { name: 'site_name', type: 'string' },
        { name: 'address', type: 'string', isOptional: true },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'site_areas',
      columns: [
        { name: 'server_id', type: 'number', isOptional: true },
        { name: 'customer_site_id', type: 'string' },  // local UUID of customer_site
        { name: 'area_name', type: 'string' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    // The service episode. The ONE writable table of the four: ticking an
    // existing asset into a repeat round is creating an episode against it,
    // which is what gives an asset a history that outlives the job.
    tableSchema({
      name: 'assessments',
      columns: [
        { name: 'server_id', type: 'number', isOptional: true },
        { name: 'site_id', type: 'string', isOptional: true },      // the job
        { name: 'assembly_id', type: 'string', isOptional: true },  // the asset
        { name: 'machine_id', type: 'string', isOptional: true },   // one sub-machine of it
        { name: 'service_type_id', type: 'number', isOptional: true },
        { name: 'assessment_date', type: 'string' },
        { name: 'assessor_id', type: 'number', isOptional: true },
        { name: 'status', type: 'string' },  // 'In Progress' | 'Complete' | 'Abandoned'
        { name: 'is_synced', type: 'boolean' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'sites',
      columns: [
        { name: 'server_id', type: 'number', isOptional: true },
        // The name as issued, kept because delivered reports carry it, with
        // customer_id as current truth alongside (v15).
        { name: 'customer', type: 'string' },
        { name: 'customer_id', type: 'string', isOptional: true },
        // The place and area picked at job setup. Local-only through Phase 3;
        // synced since server migration 081 (no schema change here — the
        // columns already existed), so the desktop and other devices see the
        // pick. Still what a job created offline stamps its new assets with.
        { name: 'customer_site_id', type: 'string', isOptional: true },
        { name: 'area_id', type: 'string', isOptional: true },
        // Deliberately NOT optional, although a Link later job has no number
        // from 1b: a NULL from the server is stored as '', which every screen
        // already treats as "no number".
        { name: 'project_number', type: 'string' },
        { name: 'project_id', type: 'string', isOptional: true },
        { name: 'link_later_at', type: 'string', isOptional: true },
        { name: 'project_description', type: 'string', isOptional: true },
        { name: 'assessor_id', type: 'number' },
        { name: 'assessor_name', type: 'string', isOptional: true },
        { name: 'date', type: 'string' },
        { name: 'status', type: 'string', isOptional: true }, // 'Active' | 'Completed'
        { name: 'created_by', type: 'number', isOptional: true },
        { name: 'is_synced', type: 'boolean' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'assemblies',
      columns: [
        { name: 'server_id', type: 'number', isOptional: true },
        // The job that ORIGINATED this asset, and nothing more. Which jobs have
        // since assessed it is `assessments` (v15).
        { name: 'site_id', type: 'string' },
        { name: 'customer_site_id', type: 'string', isOptional: true },  // the place
        { name: 'area_id', type: 'string', isOptional: true },           // grouping in it
        { name: 'status', type: 'string', isOptional: true },  // Active | Retired | Replaced
        { name: 'assembly_name', type: 'string' },
        { name: 'description', type: 'string', isOptional: true },
        { name: 'is_in_use', type: 'boolean' },
        { name: 'asset_type', type: 'string', isOptional: true }, // 'standalone' | 'assembly'
        { name: 'manufacturer', type: 'string', isOptional: true },
        { name: 'model', type: 'string', isOptional: true },
        { name: 'serial_number', type: 'string', isOptional: true },
        { name: 'machine_category', type: 'string', isOptional: true },  // v23, standalone only
        { name: 'picture_url', type: 'string', isOptional: true },
        { name: 'nameplate_photo_url', type: 'string', isOptional: true },
        // v22 — where the asset is, set at the desk. Pull-only.
        { name: 'latitude', type: 'number', isOptional: true },
        { name: 'longitude', type: 'number', isOptional: true },
        { name: 'is_synced', type: 'boolean' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'machines',
      columns: [
        { name: 'server_id', type: 'number', isOptional: true },
        { name: 'assembly_id', type: 'string' },
        { name: 'status', type: 'string', isOptional: true },  // Active | Retired | Replaced
        { name: 'machine_name_reference', type: 'string' },
        { name: 'machine_category', type: 'string', isOptional: true },
        { name: 'machine_use', type: 'string', isOptional: true },
        { name: 'serial_number', type: 'string', isOptional: true },
        { name: 'manufacturer', type: 'string', isOptional: true },
        { name: 'model', type: 'string', isOptional: true },
        { name: 'description', type: 'string', isOptional: true },
        { name: 'picture_url', type: 'string', isOptional: true },
        { name: 'nameplate_photo_url', type: 'string', isOptional: true },
        { name: 'safety_function_tests', type: 'string', isOptional: true },
        { name: 'safety_function_tests_notes', type: 'string', isOptional: true },
        { name: 'is_synced', type: 'boolean' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'question_sets',
      columns: [
        { name: 'server_id', type: 'number', isOptional: true },
        { name: 'set_name', type: 'string' },
        { name: 'description', type: 'string', isOptional: true },
        { name: 'is_base', type: 'boolean' },
        { name: 'is_default', type: 'boolean', isOptional: true },
        { name: 'applies_to', type: 'string', isOptional: true }, // 'assembly' | 'site'
        { name: 'framework_id', type: 'string' },                  // local UUID of checklist_framework
        { name: 'created_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'questions',
      columns: [
        { name: 'server_id', type: 'number', isOptional: true },
        { name: 'question_set_id', type: 'string' },
        { name: 'question_reference', type: 'string' },
        { name: 'question_number', type: 'string' },
        { name: 'question_text', type: 'string' },
        { name: 'regulation_number', type: 'number' },
        { name: 'q_index', type: 'number' },
        { name: 'pinned_note', type: 'string', isOptional: true },
        { name: 'is_retired', type: 'boolean', isOptional: true },
      ],
    }),
    tableSchema({
      name: 'checklist_instances',
      columns: [
        { name: 'server_id', type: 'number', isOptional: true },
        { name: 'assembly_id', type: 'string', isOptional: true },
        { name: 'site_id', type: 'string', isOptional: true },
        { name: 'assessor_id', type: 'number' },
        { name: 'assessor_name', type: 'string', isOptional: true },
        { name: 'date', type: 'string' },
        { name: 'status', type: 'string' }, // 'In Progress' | 'Complete'
        // JSON string of server question_set_ids, e.g. "[1,2]"
        // Set on creation; used to resolve questions offline.
        { name: 'question_set_ids', type: 'string', isOptional: true },
        { name: 'framework_id', type: 'string', isOptional: true },  // local UUID of checklist_framework
        { name: 'is_synced', type: 'boolean' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'checklist_responses',
      columns: [
        { name: 'server_id', type: 'number', isOptional: true },
        { name: 'checklist_id', type: 'string' },
        { name: 'question_id', type: 'string' },
        { name: 'answer', type: 'string' }, // 'Yes' | 'No' | 'N/A'
        { name: 'notes', type: 'string', isOptional: true },
        { name: 'photo_url', type: 'string', isOptional: true },
        { name: 'is_synced', type: 'boolean' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'floor_plans',
      columns: [
        { name: 'server_id',  type: 'number', isOptional: true },
        { name: 'site_id',    type: 'string' },
        { name: 'name',       type: 'string' },
        { name: 'image_url',  type: 'string', isOptional: true },
        { name: 'sort_order', type: 'number' },
        { name: 'is_synced',  type: 'boolean' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'floor_plan_markers',
      columns: [
        { name: 'server_id',     type: 'number', isOptional: true },
        { name: 'floor_plan_id', type: 'string' },
        { name: 'assembly_id',   type: 'string', isOptional: true },
        { name: 'machine_id',    type: 'string', isOptional: true },
        { name: 'x_percent',     type: 'number' },
        { name: 'y_percent',     type: 'number' },
        { name: 'is_synced',     type: 'boolean' },
        { name: 'created_at',    type: 'number' },
        { name: 'updated_at',    type: 'number' },
      ],
    }),
    tableSchema({
      name: 'risk_evaluations',
      columns: [
        { name: 'server_id', type: 'number', isOptional: true },
        { name: 'machine_id', type: 'string', isOptional: true },
        { name: 'assembly_id', type: 'string', isOptional: true },
        { name: 'site_id', type: 'string', isOptional: true },
        { name: 'checklist_id', type: 'string', isOptional: true },
        { name: 'non_compliance_reference', type: 'string', isOptional: true },
        { name: 'what_might_go_wrong', type: 'string', isOptional: true },
        { name: 'hazardous_movement_types', type: 'string', isOptional: true },
        { name: 'hazard_description', type: 'string' },
        { name: 'hazard_category', type: 'string', isOptional: true },
        { name: 'photo_url', type: 'string', isOptional: true },
        // The hazard photo before the assessor drew on it. Annotation flattens
        // strokes into photo_url, so this is the only surviving clean copy —
        // AI control illustrations need it as the machine's geometry reference.
        // Null when the photo was never annotated.
        { name: 'photo_original_url', type: 'string', isOptional: true },
        { name: 'pre_control_severity', type: 'string', isOptional: true },
        { name: 'pre_control_probability', type: 'string', isOptional: true },
        { name: 'pre_control_score', type: 'number', isOptional: true },
        { name: 'pre_control_rating', type: 'string', isOptional: true },
        { name: 'control_description', type: 'string', isOptional: true },
        { name: 'post_control_severity', type: 'string', isOptional: true },
        { name: 'post_control_probability', type: 'string', isOptional: true },
        { name: 'post_control_score', type: 'number', isOptional: true },
        { name: 'post_control_rating', type: 'string', isOptional: true },
        { name: 'is_safety_function', type: 'boolean', isOptional: true },
        { name: 'required_performance_level', type: 'string', isOptional: true }, // 'a'..'e'
        { name: 'created_by', type: 'number', isOptional: true },
        { name: 'is_library_item', type: 'boolean', isOptional: true },
        { name: 'floor_plan_id', type: 'string', isOptional: true },
        { name: 'location_x',    type: 'number', isOptional: true },
        { name: 'location_y',    type: 'number', isOptional: true },
        { name: 'review_status',    type: 'string', isOptional: true }, // ReviewStatus (RiskEvaluation.model.ts)
        { name: 'edited_reference', type: 'string', isOptional: true },
        { name: 'edited_hazard',    type: 'string', isOptional: true },
        { name: 'edited_control',   type: 'string', isOptional: true },
        // Set only on a hazard first raised during a control review, so the
        // control review report can list it as a new finding instead of it
        // joining the original assessment's list silently. Null on every
        // evaluation from the normal PUWER flow.
        { name: 'control_review_round_id', type: 'string', isOptional: true },
        { name: 'library_source_eval_id', type: 'number', isOptional: true },
        { name: 'is_synced', type: 'boolean' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'control_review_rounds',
      columns: [
        { name: 'server_id',   type: 'number', isOptional: true },
        { name: 'site_id',     type: 'string' },
        { name: 'round_no',    type: 'number' },
        { name: 'name',        type: 'string', isOptional: true },
        { name: 'review_date', type: 'string' },
        { name: 'assessor_id', type: 'number', isOptional: true },
        { name: 'status',      type: 'string' },   // 'In Progress' | 'Complete' | 'Abandoned'
        // The rating filter the round was started with, e.g. '["High","Severe"]',
        // and the frozen worklist it resolved to, e.g. '[4821,4822]'. Both are
        // server-owned: the device reads them to render scope and progress and
        // never writes them back, or a completion count would mean nothing.
        { name: 'scope_ratings',   type: 'string', isOptional: true },
        { name: 'scope_client_actioned_only', type: 'boolean', isOptional: true },
        { name: 'scope_eval_ids',  type: 'string', isOptional: true },
        { name: 'observations',    type: 'string', isOptional: true },
        { name: 'completed_at',    type: 'string', isOptional: true },
        { name: 'is_synced',  type: 'boolean' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'control_reviews',
      columns: [
        { name: 'server_id', type: 'number', isOptional: true },
        { name: 'round_id',  type: 'string' },
        { name: 'eval_id',   type: 'string' },
        // Null until the assessor records something: the row exists from round
        // start so the worklist is a list of records, not a client-side join.
        { name: 'outcome',            type: 'string', isOptional: true },
        { name: 'actual_control',     type: 'string', isOptional: true },
        { name: 'notes',              type: 'string', isOptional: true },
        { name: 'photo_url',          type: 'string', isOptional: true },
        { name: 'photo_original_url', type: 'string', isOptional: true },
        { name: 'actual_severity',    type: 'string', isOptional: true },
        { name: 'actual_probability', type: 'string', isOptional: true },
        // Written by the server from severity + probability on every push. Held
        // locally only so the card can show a rating offline.
        { name: 'actual_score',       type: 'number', isOptional: true },
        { name: 'actual_rating',      type: 'string', isOptional: true },
        // The customer's portal claim as it stood when the round started. This
        // snapshot is why client_actions is not synced: it is an insert-only log
        // that grows without bound, and every sync pulls every row of every
        // synced table.
        { name: 'client_claim_action_id',      type: 'number', isOptional: true },
        { name: 'client_claim_actioned',       type: 'boolean', isOptional: true },
        { name: 'client_claim_action_type',    type: 'string', isOptional: true },
        { name: 'client_claim_completed_by',   type: 'string', isOptional: true },
        { name: 'client_claim_completed_date', type: 'string', isOptional: true },
        { name: 'client_claim_notes',          type: 'string', isOptional: true },
        { name: 'client_claim_photo_urls',     type: 'string', isOptional: true },
        { name: 'review_status', type: 'string', isOptional: true }, // 'Pending' | 'Approved'
        { name: 'is_synced',  type: 'boolean' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    // ---------------------------------------------------------------------
    // The digital notepad (v16).
    //
    // The CE job register, pull-only and cut to what a job picker shows. CE
    // marking itself is desktop work; this is here so a note taken on site can
    // name the CE job it belongs to.
    // ---------------------------------------------------------------------
    tableSchema({
      name: 'ce_projects',
      columns: [
        { name: 'server_id',      type: 'number', isOptional: true },
        { name: 'customer',       type: 'string' },
        { name: 'project_number', type: 'string', isOptional: true },
        { name: 'date',           type: 'string' },
        { name: 'status',         type: 'string', isOptional: true },  // 'Active' | 'Completed'
        { name: 'created_at',     type: 'number' },
        { name: 'updated_at',     type: 'number' },
      ],
    }),
    // One entry: text, a photo, or both. Several photos are several entries —
    // the desk drags one photo into one field at a time.
    //
    // Exactly one of site_id / ce_project_id is set, and job_kind says which.
    // used_at is written at the desk when the entry is dragged into a field and
    // is READ-ONLY here: the device shows an entry as spent, and cannot un-spend
    // one by replaying a stale row.
    tableSchema({
      name: 'notepad_notes',
      columns: [
        { name: 'server_id',     type: 'number', isOptional: true },
        { name: 'job_kind',      type: 'string' },                    // 'puwer' | 'ce'
        { name: 'site_id',       type: 'string', isOptional: true },       // local UUID of site
        { name: 'ce_project_id', type: 'string', isOptional: true },       // local UUID of ce_project
        { name: 'body',          type: 'string', isOptional: true },
        { name: 'photo_url',     type: 'string', isOptional: true },
        // The un-annotated copy, set only when the assessor actually drew on
        // the photo. Annotation flattens the strokes into photo_url, so this is
        // the only clean image left; NULL means "never drawn on", which is why
        // it is not backfilled from photo_url.
        { name: 'photo_original_url', type: 'string', isOptional: true },
        // When the assessor wrote it, which is not created_at once a note is
        // typed in a blackspot and reaches the server hours later.
        { name: 'captured_at',   type: 'string' },
        { name: 'author_id',     type: 'number', isOptional: true },
        { name: 'used_at',       type: 'string', isOptional: true },
        { name: 'used_by',       type: 'number', isOptional: true },
        { name: 'is_synced',     type: 'boolean' },
        { name: 'created_at',    type: 'number' },
        { name: 'updated_at',    type: 'number' },
      ],
    }),
    // -----------------------------------------------------------------------
    // A subject's 3D model photos (v18). MESH_PLAN §4.
    //
    // One row per asset or sub-machine: front, left, right, back. The FRONT is
    // that record's own picture_url, mirrored here — the other three are
    // optional. The back is the one that earns the extra walk: on most plant
    // the isolator is round the back, and a model that has never seen the back
    // INVENTS it.
    //
    // The device CAPTURES; it never generates. Generation costs credits per
    // click and stays a deliberate action on the desktop (MESH_PLAN §7), which
    // is also the only place anybody is watching the job it starts.
    //
    // Exactly one subject: machine_id for a sub-machine, or assembly_id alone
    // for an asset photographed as a whole. Both carry picture_url on the
    // server and both are worth a proxy.
    // -----------------------------------------------------------------------
    tableSchema({
      name: 'asset_model_capture_sets',
      columns: [
        { name: 'server_id',      type: 'number', isOptional: true },
        { name: 'assembly_id',    type: 'string' },                      // local UUID of assembly
        { name: 'machine_id',     type: 'string', isOptional: true },    // local UUID of sub-machine
        // 'Active' or 'Discarded' — the same two states asset_models uses.
        { name: 'status',         type: 'string' },
        // In the order they are sent to the provider. The first image is the
        // primary front view, so the order is data, not presentation, and it
        // mirrors the record photo rather than being shot separately.
        { name: 'shot_front_url', type: 'string', isOptional: true },
        { name: 'shot_left_url',  type: 'string', isOptional: true },
        { name: 'shot_right_url', type: 'string', isOptional: true },
        { name: 'shot_rear_url',  type: 'string', isOptional: true },
        // What the desk needs to know before generating: "rear blocked by
        // services", "guard removed for the third shot".
        { name: 'note',           type: 'string', isOptional: true },
        { name: 'captured_by',    type: 'number', isOptional: true },    // server-owned
        { name: 'captured_at',    type: 'string' },
        { name: 'is_synced',      type: 'boolean' },
        { name: 'created_at',     type: 'number' },
        { name: 'updated_at',     type: 'number' },
      ],
    }),
    // v22 — site routes. route_date is YYYY-MM-DD, the day on the ground.
    tableSchema({
      name: 'site_routes',
      columns: [
        { name: 'server_id',  type: 'number', isOptional: true },
        { name: 'site_id',    type: 'string' },                    // local UUID of site
        { name: 'route_date', type: 'string' },
        { name: 'title',      type: 'string', isOptional: true },
        { name: 'notes',      type: 'string', isOptional: true },
        { name: 'created_by', type: 'number', isOptional: true },  // server user_id; read-only
        { name: 'is_synced',  type: 'boolean' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    // What a stop IS (kind, asset, waypoint, coordinates, mode) is the desk's and
    // dropped by the server on push; the phone writes route_id, sequence, status,
    // status_at and notes.
    tableSchema({
      name: 'site_route_stops',
      columns: [
        { name: 'server_id',     type: 'number', isOptional: true },
        { name: 'route_id',      type: 'string' },                    // local UUID of site_route
        { name: 'sequence',      type: 'number' },
        { name: 'stop_kind',     type: 'string' },                    // 'asset' | 'waypoint' | 'return'
        { name: 'assembly_id',   type: 'string', isOptional: true },  // local UUID of assembly
        { name: 'waypoint_name', type: 'string', isOptional: true },
        { name: 'latitude',      type: 'number', isOptional: true },
        { name: 'longitude',     type: 'number', isOptional: true },
        { name: 'travel_mode',   type: 'string' },                    // 'walk' | 'drive'
        { name: 'status',        type: 'string' },                    // planned|arrived|done|skipped
        { name: 'status_at',     type: 'string', isOptional: true },
        { name: 'status_by',     type: 'number', isOptional: true },  // server user_id; read-only
        { name: 'notes',         type: 'string', isOptional: true },
        { name: 'is_synced',     type: 'boolean' },
        { name: 'created_at',    type: 'number' },
        { name: 'updated_at',    type: 'number' },
      ],
    }),
  ],
});
