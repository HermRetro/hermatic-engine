import { mount } from '@hermretro/hermatic-engine/shell'
import story from './story.json'
import world from './world.json'

mount(document.querySelector('main'), world, { story })
