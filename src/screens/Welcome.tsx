import { Button, RowLink, Card } from '../ui/kit';
import { navigate } from '../ui/route';

export function Welcome() {
  return (
    <div className="mx-auto max-w-lg space-y-5 p-4 pt-8">
      <h1 className="text-3xl font-bold leading-tight">Try big decisions before you make them</h1>
      <p className="text-lg text-muted-foreground">
        Answer six questions, then see what a home, a child, a new job or an earlier retirement does
        to your whole life.
      </p>
      <div className="space-y-3">
        <Button className="w-full" onClick={() => navigate('/start/1')}>
          Start my plan
        </Button>
        <Button variant="secondary" className="w-full" onClick={() => navigate('/examples')}>
          See an example
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        No account. Your plan is saved only in this browser, and it is not financial advice.
      </p>
      <Card className="!p-0">
        <RowLink
          to="/menu"
          title="I already have a plan file"
          detail="Open the menu to import it"
        />
      </Card>
    </div>
  );
}
