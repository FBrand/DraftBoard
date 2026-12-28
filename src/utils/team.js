/** An expert's own team, which is in their record. Importing this binds it. */
import { AUTHORS, patch } from './records';
import { authorFields } from '../data/fieldNames';
import { repository } from '../data/repository';
import { getSessionTeam, setTeamSource } from './appSettings';

const record = () => {
    const mine = repository.isExpert() ? repository.get(AUTHORS, repository.identity()) : null;
    return mine ? authorFields.fat(mine) : null;
};
const save = team => patch(AUTHORS, authorFields, repository.identity(), { team });

setTeamSource({ record, save });

/** Gives an expert a team of their own the first time: the browser's, else the show's. */
export async function takeUpTeam() {
    await repository.ready('settings');
    const mine = record();
    if (mine && !mine.team && repository.hasRead('settings')) await save(getSessionTeam());
}
