import useUrlParam from './useUrlParam';
import { linkedBoard, listBoards } from '../utils/boardRegistry';

/**
 * The board Draft and UDFA show, kept in the address. Choosing another changes
 * it in place: nothing is reloaded in the middle of a show.
 */
export default function useBoardChoice() {
    const [wanted, setWanted] = useUrlParam('board', '');
    return { boards: listBoards(), activeId: linkedBoard(wanted)?.id ?? null, choose: board => setWanted(board.id) };
}
