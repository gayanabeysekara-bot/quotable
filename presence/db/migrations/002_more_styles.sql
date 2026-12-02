-- Four more styles (Dec 2026): whiteboard, datastory, shapemorph, particles.
ALTER TABLE brands DROP CONSTRAINT IF EXISTS brands_template_check;
ALTER TABLE brands ADD CONSTRAINT brands_template_check
  CHECK (template IN ('kinetic', 'editorial', 'whiteboard', 'datastory', 'shapemorph', 'particles'));
