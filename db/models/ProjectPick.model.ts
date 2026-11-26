import { Model } from '@nozbe/watermelondb';
import { field, date, readonly } from '@nozbe/watermelondb/decorators';

/**
 * A numbered project, for the job form's offline project picker (server
 * migration 093, SWIMLANE_INTEGRATION_PLAN.md §4).
 *
 * PULL-ONLY. Projects are created through the bridge, online, so that every app
 * draws its number from one sequence; a phone that could invent one would
 * bring back the duplicate numbers the bridge exists to end. The picker shows
 * `isOpen` rows only. `customerId` is a local UUID, resolved on pull, so
 * picking a project can fill the job's customer offline.
 */
export default class ProjectPick extends Model {
  static table = 'project_pick';

  @field('server_id') declare serverId: number | null;
  @field('project_number') declare projectNumber: string | null;
  @field('name') declare name: string | null;
  @field('customer_id') declare customerId: string | null;
  @field('customer_name') declare customerName: string | null;
  @field('is_open') declare isOpen: boolean;
  @readonly @date('created_at') declare createdAt: Date;
  @date('updated_at') declare updatedAt: Date;
}
