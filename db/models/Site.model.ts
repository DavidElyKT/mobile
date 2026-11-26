import { Model, Query } from '@nozbe/watermelondb';
import { field, date, children, readonly } from '@nozbe/watermelondb/decorators';
import type Assembly from './Assembly.model';

export default class Site extends Model {
  static table = 'sites';
  static associations = {
    assemblies: { type: 'has_many' as const, foreignKey: 'site_id' },
  };

  @field('server_id') declare serverId: number | null;
  // The customer name AS ISSUED — delivered reports carry it and it is never
  // rewritten. customerId is current truth alongside it, and is null on a job
  // whose customer nobody has placed yet.
  @field('customer') declare customer: string;
  @field('customer_id') declare customerId: string | null;
  // The place picked at job setup — synced since server migration 081. Job
  // setup's new assets are stamped with it.
  @field('customer_site_id') declare customerSiteId: string | null;
  @field('area_id') declare areaId: string | null;
  @field('project_number') declare projectNumber: string;
  // The job's numbered project (v24, server 093): a project_pick local UUID.
  // The server only ever fills a NULL from a push, so a stale phone can't undo
  // a link made at the desk. link_later_at is server-owned, pulled for the label.
  @field('project_id') declare projectId: string | null;
  @field('link_later_at') declare linkLaterAt: string | null;
  @field('project_description') declare projectDescription: string;
  @field('assessor_id') declare assessorId: number;
  @field('assessor_name') declare assessorName: string;
  @field('date') declare date: string;
  @field('status') declare status: string; // 'Active' | 'Completed'
  @field('created_by') declare createdBy: number;
  @field('is_synced') declare isSynced: boolean;
  @readonly @date('created_at') declare createdAt: Date;
  @date('updated_at') declare updatedAt: Date;

  @children('assemblies') declare assemblies: Query<Assembly>;
}
